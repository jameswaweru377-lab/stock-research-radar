import {relativeVolume as volumeRatio} from "../facts";
import {unstable_cache} from "next/cache";
import {memoryCache} from "./memory-cache";
import {fetchWithoutRedirect} from "@/lib/fetch-without-redirect";
import {marketSessionOpen,marketSessionDate} from "@/lib/studio/market-session";
import {riskObservation,openingVolume,type RiskBar} from "./confirmed-risk";
type Session={date:string;open:string;close:string};
const ny=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
function utc(date:string,clock:string){let t=Date.parse(date+"T"+clock+":00Z");for(let i=0;i<2;i++){const parts=Object.fromEntries(ny.formatToParts(new Date(t)).map(p=>[p.type,p.value]));const delta=Number(clock.slice(0,2))*60+Number(clock.slice(3))-Number(parts.hour)*60-Number(parts.minute);t+=delta*60000}return t}
async function request(base:string,pathname:string,params:Record<string,string>){const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;if(!key||!secret)throw Error("Feed unavailable");const url=new URL(pathname,base);for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);const r=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(8000),cache:"no-store"});if(!r.ok)throw Error("Feed unavailable");return r.json()}
const calendar=memoryCache(unstable_cache(async(date:string)=>{const start=new Date(Date.parse(date+"T00:00:00Z")-35*86400000).toISOString().slice(0,10);const rows=await request("https://paper-api.alpaca.markets","/v2/calendar",{start,end:date}) as Session[];if(!Array.isArray(rows))throw Error("Calendar unavailable");return rows.sort((a,b)=>a.date.localeCompare(b.date))},["confirmed-risk-calendar-v1"],{revalidate:3600}),3600);
async function bars(symbols:string[],start:number,end:number){const r=await request("https://data.alpaca.markets","/v2/stocks/bars",{symbols:symbols.join(","),feed:"iex",timeframe:"1Min",adjustment:"split",start:new Date(start).toISOString(),end:new Date(end).toISOString(),limit:"10000",sort:"asc"});if(r.next_page_token||!r.bars||typeof r.bars!=="object")throw Error("Incomplete bars");return r.bars as Record<string,RiskBar[]>}
const historical=memoryCache(unstable_cache(async(symbols:string[],date:string)=>{const sessions=(await calendar(date)).filter(s=>s.date<date).slice(-14);if(sessions.length!==14)throw Error("Insufficient calendar");const values:Record<string,(number|null)[]>={};for(const symbol of symbols)values[symbol]=[];for(const s of sessions){const open=utc(s.date,s.open),data=await bars(symbols,open,open+300000-1);for(const symbol of symbols)values[symbol].push(openingVolume(data[symbol]??[],open))}
 const prev=sessions.at(-1)!,close=utc(prev.date,prev.close),prior=await bars(symbols,close-60000,close-1);
 return Object.fromEntries(symbols.map(symbol=>{const v=values[symbol],b=prior[symbol]?.find(x=>Date.parse(x.t)===close-60000);return [symbol,{average:v.every(x=>x!==null)?v.reduce<number>((s,x)=>s+(x??0),0)/14:null,previousClose:b&&Number.isFinite(b.c)&&b.c>0?b.c:null}]}))
},["confirmed-risk-opening-history-v1"],{revalidate:3600}),3600);
const current=memoryCache(unstable_cache(async(symbols:string[],date:string,minute:number)=>{
 const open=utc(date,"09:30");let data:Record<string,RiskBar[]>={},live=true;
 if(minute>open)try{data=await bars(symbols,open,minute-1)}catch{live=false}
 return Object.fromEntries(symbols.map(symbol=>{const x=riskObservation(data[symbol]??[],open,minute,live);console.info(JSON.stringify({event:"risk-iex-coverage",symbol,asOf:x.asOf,coveragePct:x.coveragePct,expectedMinutes:x.expectedMinutes,observedMinutes:x.observedMinutes,flags:x.flags,live}));return [symbol,x]}))
},["confirmed-risk-current-v2"],{revalidate:60}),60);
export async function readRiskObservations(symbols:string[],includeHistory:boolean,now=new Date(),historyBudgetMs?:number){
 const date=marketSessionDate(now),minute=Math.floor(now.valueOf()/60000)*60000;
 if(!date||!marketSessionOpen(now))return {status:"unavailable",reason:"Regular session is not live",rows:[],feed:"IEX",asOf:null};
 const historyWork=includeHistory?historical(symbols,date).catch(()=>null):Promise.resolve(null);
 let timer:ReturnType<typeof setTimeout>|undefined;
 const historyResult=historyBudgetMs===undefined?historyWork:Promise.race([historyWork,new Promise<null>(resolve=>{timer=setTimeout(()=>resolve(null),historyBudgetMs);})]);
 const [observations,history]=await Promise.all([current(symbols,date,minute),historyResult]).finally(()=>{if(timer!==undefined)clearTimeout(timer);});
 const rows=symbols.map(symbol=>{const x=observations[symbol],h=history?.[symbol];return {symbol,...x,relativeVolume:volumeRatio(x.openingVolume,h?.average),gap:x.openPrice!==null&&h?.previousClose!=null?100*(x.openPrice/h.previousClose-1):null}});
 return {status:"ok",rows,feed:"IEX",asOf:new Date(minute).toISOString(),reason:null};
}

