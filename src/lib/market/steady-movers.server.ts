import {unstable_cache} from "next/cache";
import {fetchWithoutRedirect} from "../fetch-without-redirect";
import {parseBars,type ChartBar} from "./chart-intervals";
import {getAlpacaMarketMovers,type MarketMover} from "./alpaca-movers";
import {regularSessionEnd} from "./mover-windows.server";
import {getNewsEvidence} from "../studio/news";
import {dailyContext,scoreSteadiness,steadyFilters,type SteadyMover,type SteadyMoversResult} from "./steady-movers";
export type {SteadyMoversResult};

const oneMinute=60_000;
const source="Alpaca SIP 5-minute bars (≥15 min delayed) and daily bars · price from the SIP movers ranking · Alpaca news";

async function multiBars(symbols:string[],params:Record<string,string>,maxPages=3){
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)throw Error("Market feed not configured.");
 const out:Record<string,ChartBar[]>={};let token:string|null=null;
 for(let page=0;page<maxPages;page++){
  const url=new URL("https://data.alpaca.markets/v2/stocks/bars");
  url.search=new URLSearchParams({symbols:symbols.join(","),feed:"sip",adjustment:"split",sort:"asc",limit:"10000",...params,...(token?{page_token:token}:{})}).toString();
  const res=await fetchWithoutRedirect(url,{cache:"no-store",signal:AbortSignal.timeout(8000),headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"}});
  if(!res.ok){await res.body?.cancel().catch(()=>{});throw Error("Provider bars HTTP "+res.status);}
  const data=await res.json() as {bars?:Record<string,unknown[]>;next_page_token?:string|null};
  for(const [s,v] of Object.entries(data.bars??{}))out[s]=[...(out[s]??[]),...parseBars(v)];
  token=data.next_page_token??null;if(!token)break;
 }
 return out;
}

function regularOpen(date:string,close:number){
 // Regular session is 6.5 hours, except early-close days, which still open at 9:30 ET.
 const end=new Date(close),hour=end.getUTCHours();
 const early=hour===18||hour===17;return close-(early?3.5:6.5)*3600_000;
}

export async function loadSteadyMovers(now=new Date()):Promise<SteadyMoversResult>{
 const empty=(reason:string,extra:Partial<SteadyMoversResult>={}):SteadyMoversResult=>({status:"unavailable",reason,session:null,sessionDate:null,barsAsOf:null,rankedAt:null,candidates:0,rows:[],source,...extra});
 const ranking=await getAlpacaMarketMovers(now);
 if(ranking.status!=="ok"||!ranking.sessionDate)return empty(ranking.reason??"Movers ranking unavailable.");
 if(ranking.session!=="regular"&&ranking.session!=="last-completed")return empty("Momentum reads the regular session; the regular market is not open yet.");
 const date=ranking.sessionDate,close=regularSessionEnd(date);if(close===null)return empty("Session hours unavailable.");
 const open=regularOpen(date,close);
 const end=Math.min(close,now.valueOf()-15*oneMinute);
 if(end-open<30*oneMinute)return empty("Waiting for the first 30 minutes of trading (data is 15 minutes delayed).",{session:ranking.session,sessionDate:date});
 const pick=(rows:MarketMover[])=>rows.filter(r=>r.price>=steadyFilters.minPrice&&Math.abs(r.percentChange)>=steadyFilters.minChangePercent&&r.securityType!=="other"&&/^[A-Z][A-Z0-9.]{0,9}$/.test(r.symbol));
 const candidates=[...pick(ranking.gainers),...pick(ranking.losers)].slice(0,90);
 if(!candidates.length)return empty("No liquid movers of 5% or more right now.",{session:ranking.session,sessionDate:date});
 const symbols=[...new Set(candidates.map(c=>c.symbol))];
 const [intraday,daily]=await Promise.all([
  multiBars(symbols,{timeframe:"5Min",start:new Date(open).toISOString(),end:new Date(end).toISOString()}),
  multiBars(symbols,{timeframe:"1Day",start:new Date(open-130*86400_000).toISOString(),end:new Date(open-oneMinute).toISOString()}),
 ]);
 const elapsed=(end-open)/(close-open);
 const scored:SteadyMover[]=[];
 for(const c of candidates){
  const bars=(intraday[c.symbol]??[]).filter(b=>{const t=Date.parse(b.timestamp);return t>=open&&t+5*oneMinute<=end;});
  const ctx=dailyContext((daily[c.symbol]??[]).map(b=>({...b,timestamp:new Date(Date.parse(b.timestamp)+12*3600_000).toISOString().slice(0,10)+"T00:00:00Z"})),date);
  const s=scoreSteadiness({symbol:c.symbol,name:c.name,price:c.price,changePercent:c.percentChange,change:c.change},bars,ctx.avgDailyVolume,elapsed);
  if(!s||s.dollarVolume<steadyFilters.minDollarVolume)continue;
  scored.push({symbol:c.symbol,name:c.name,price:c.price,changePercent:c.percentChange,...s,change5d:ctx.change5d,change20d:ctx.change20d,pastSpikes:ctx.pastSpikes,pastSpikesFaded:ctx.pastSpikesFaded,news:{count:0,headline:null,url:null}});
 }
 // News only for the rows people will look at (bounded: one request).
 const top=scored.filter(r=>r.label!=="Faded").sort((a,b)=>b.steadyScore-a.steadyScore).slice(0,30);
 if(top.length){
  try{
   // The news adapter accepts at most 15 symbols per request.
   const groups=[top.slice(0,15),top.slice(15,30)].filter(g=>g.length);
   const parts=await Promise.all(groups.map(g=>getNewsEvidence(g.map(r=>r.symbol),now).catch(()=>null)));
   const news={items:parts.flatMap(p=>p?.status==="ok"?p.items:[])};
   const since=open-17.5*3600_000;
   for(const r of top){
    const items=news.items.filter(n=>n.symbols.includes(r.symbol)&&Date.parse(n.publishedAt)>=since).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt));
    r.news={count:items.length,headline:items[0]?.headline??null,url:items[0]?.url??null};
   }
  }catch{/* news stays 0 / unknown */}
 }
 return {status:"ok",reason:null,session:ranking.session,sessionDate:date,barsAsOf:new Date(end).toISOString(),rankedAt:ranking.lastUpdated,candidates:candidates.length,rows:scored,source};
}

/** Shared by all viewers for two minutes (one set of provider requests per slot). */
export function getSteadyMovers(now=new Date()){
 const slot=Math.floor(now.valueOf()/120_000);
 return unstable_cache(()=>loadSteadyMovers(new Date()),["steady-movers-v1",String(slot)],{revalidate:120})();
}
