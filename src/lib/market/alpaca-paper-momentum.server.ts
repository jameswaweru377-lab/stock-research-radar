import {analyzePatternTimeframes} from "./classical-patterns";
/** Owner-only, bounded IEX snapshot sampler. REST sampling is not a consolidated tick stream. */
import { unstable_cache } from "next/cache";
import { getAlpacaMarketMovers, MAX_SIP_RANK_AGE_MS, MAX_SIP_EXTENDED_RANK_AGE_MS, type MarketMoversResult } from "./alpaca-movers";
import { marketSessionDate, marketSessionOpen, marketSessionState, marketSessionTradingDate, previousMarketSessionDate } from "../studio/market-session";
import { analyzeClosedBars, PAPER_MAX_TRADE_AGE_MS, PAPER_POLL_SECONDS, PAPER_RULE_VERSION, type PaperObservation } from "./momentum-paper-engine";
import type { MomentumBar } from "./momentum-engine";

export type TopMoverPaperFeed = {
  status:"ready"|"closed"|"unavailable"; feed:"IEX"; mode:"sampled-rest"; ruleVersion:string;
  checkedAt:string; sessionDate:string|null; marketState:"pre-market"|"regular"|"after-hours"|"overnight"|"closed"; rankingAsOf:string|null; rows:PaperObservation[];
  rankFeed?:"SIP"|"IEX"; coverage:{ eligible:number; fresh:number }|null; refreshAfterSeconds:number; reason:string|null;
};
type Env=Record<string,string|undefined>;
type Deps={now?:Date;env?:Env;fetcher?:typeof fetch;getMovers?:()=>Promise<MarketMoversResult>};
type History=Record<string,MomentumBar[]>;
type Auth={key:string;secret:string};
const MINUTE=60_000;
const MAX_LIVE_OBSERVATION_AGE_MS=3*60_000;
const symbolPattern=/^[A-Z][A-Z0-9.-]{0,14}$/;
const record=(o:unknown):Record<string,unknown>|null=>o&&typeof o==="object"&&!Array.isArray(o)?o as Record<string,unknown>:null;
const positive=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>0;
const time=(n:unknown):string|null=>typeof n==="string"&&Number.isFinite(Date.parse(n))?new Date(n).toISOString():null;

function sessionBounds(date:string):{start:number;end:number}|null{
  // Exactly one of these UTC candidates is 09:30 New York, accounting for DST via the existing exchange calendar.
  const starts=["13:30","14:30"].map(h=>Date.parse(date+"T"+h+":00Z"));
  const start=starts.find(t=>marketSessionDate(new Date(t))===date&&marketSessionOpen(new Date(t))&&!marketSessionOpen(new Date(t-MINUTE)));
  if(start===undefined)return null;
  const length=marketSessionOpen(new Date(start+210*MINUTE))?390:210;
  return {start,end:start+length*MINUTE};
}
/** While closed, rearm at the next pre-market, regular, after-hours or overnight session. */
function nextSessionRefresh(now:Date):number{
  const start=now.valueOf(),limit=start+8*24*60*60_000,step=5*60_000;
  for(let instant=start+step;instant<=limit;instant+=step){
    if(marketSessionState(new Date(instant))!=="closed")
      return Math.max(PAPER_POLL_SECONDS,Math.ceil((instant-start)/1000));
  }
  return 300;
}
async function boundedJson(response:Response,maxBytes:number):Promise<unknown>{
  const length=response.headers.get("content-length");
  if(!response.ok||!response.body||(length!==null&&(!/^\d+$/.test(length)||Number(length)>maxBytes))){
    await response.body?.cancel().catch(()=>undefined);
    throw new Error(response.status===429?"rate-limited":"upstream-unavailable");
  }
  const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
  let bytes=0,body="";
  try{
    while(true){
      const chunk=await reader.read();if(chunk.done)break;
      bytes+=chunk.value.byteLength;if(bytes>maxBytes){await reader.cancel();throw new Error("oversized");}
      body+=decoder.decode(chunk.value,{stream:true});
    }
    return JSON.parse(body+decoder.decode()) as unknown;
  }finally{reader.releaseLock();}
}
async function ask(path:string,params:Record<string,string>,auth:Auth,fetcher:typeof fetch,maxBytes:number){
  const url=new URL("https://data.alpaca.markets/v2/stocks/"+path);
  for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
  return boundedJson(await fetcher(url,{
    headers:{"APCA-API-KEY-ID":auth.key,"APCA-API-SECRET-KEY":auth.secret,Accept:"application/json"},
    cache:"no-store",redirect: "manual",signal:AbortSignal.timeout(7000),
  }),maxBytes);
}
function parseBar(raw:unknown,start:number,end:number):MomentumBar|null{
  const b=record(raw);if(!b)return null;
  const t=time(b.t),o=b.o,h=b.h,l=b.l,c=b.c,v=b.v;
  if(!t||!positive(o)||!positive(h)||!positive(l)||!positive(c)||typeof v!=="number"||!Number.isSafeInteger(v)||v<=0||l>Math.min(o,c)||h<Math.max(o,c))return null;
  const ts=Date.parse(t);if(ts<start||ts+MINUTE>end||ts%MINUTE!==0)return null;
  return {timestamp:t,open:o,high:h,low:l,close:c,volume:v};
}
async function loadBars(symbols:string[],start:number,end:number,auth:Auth,fetcher:typeof fetch):Promise<History>{
  if(end<=start)return {};
  const data=record(await ask("bars",{symbols:symbols.join(","),timeframe:"1Min",start:new Date(start).toISOString(),end:new Date(end).toISOString(),limit:"10000",feed:"iex",adjustment:"raw",sort:"asc"},auth,fetcher,2_000_000));
  const raw=record(data?.bars);
  if(!raw||data?.next_page_token!==null)throw new Error("incomplete-bars");
  const history:History={};
  for(const sym of symbols){
    const rows=raw[sym];if(!Array.isArray(rows)||rows.length>390)continue;
    const valid:MomentumBar[]=[];
    for(const row of rows){const bar=parseBar(row,start,end);if(bar)valid.push(bar);}
    valid.sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
    if(new Set(valid.map(x=>x.timestamp)).size===valid.length)history[sym]=valid;
  }
  return history;
}
const credentials=(env:Env):Auth|null=>env.ALPACA_API_KEY&&env.ALPACA_API_SECRET?{key:env.ALPACA_API_KEY,secret:env.ALPACA_API_SECRET}:null;

// Cache the bounded session history by symbol set and session, not by second. Its actual closed-bar timestamp is always checked. No per-tick DB writes.
const cachedCurrentBars=unstable_cache(async(symbols:string[],start:number)=>{
  const auth=credentials(process.env);if(!auth)throw new Error("missing-auth");
  const bounds=sessionBounds(marketSessionDate(new Date(start))??"");
  if(!bounds)throw new Error("invalid-session");
  return loadBars(symbols,start,Math.min(bounds.end,Math.floor(Date.now()/MINUTE)*MINUTE),auth,fetch);
},["paper-momentum-current-bars-v2"],{revalidate:60});
const cachedWarmupBars=unstable_cache(async(symbols:string[],start:number,end:number)=>{
  const auth=credentials(process.env);if(!auth)throw new Error("missing-auth");
  return loadBars(symbols,start,end,auth,fetch);
},["paper-momentum-warmup-bars-v1"],{revalidate:3600});

// Dedupe same-process concurrent tabs. Serverless instances can still be separate; provider errors back off.
let snapshotCache:{key:string;at:number;promise:Promise<Record<string,unknown>>}|null=null;
async function snapshots(symbols:string[],auth:Auth,fetcher:typeof fetch,cache:boolean){
  const run=async()=>{
    const result=record(await ask("snapshots",{symbols:symbols.join(","),feed:"iex",currency:"USD"},auth,fetcher,512_000));
    if(!result)throw new Error("invalid-snapshot");
    return result;
  };
  if(!cache)return run();
  const key=symbols.join(","),now=Date.now();
  if(snapshotCache?.key===key&&now-snapshotCache.at<2000)return snapshotCache.promise;
  const promise=run();snapshotCache={key,at:now,promise};
  return promise;
}
function sessionTime(at:string|null,now:Date,sessionDate:string,start:number){
  if(!at)return false;
  const stamp=Date.parse(at),age=now.valueOf()-stamp;
  return stamp>=start&&age>=-2000&&age<=PAPER_MAX_TRADE_AGE_MS&&marketSessionDate(new Date(stamp))===sessionDate&&marketSessionOpen(new Date(stamp));
}

function lastCompletedSessionDate(now:Date):string|null{
 const today=marketSessionDate(now);
 if(today)for(let hours=1;hours<=12;hours++){
  const probe=new Date(now.valueOf()-hours*60*60_000);
  if(marketSessionDate(probe)===today&&marketSessionOpen(probe))return today;
 }
 return previousMarketSessionDate(now);
}
export async function getTopMoverPaperFeed(deps:Deps={}):Promise<TopMoverPaperFeed>{
  const now=deps.now??new Date(),state=marketSessionState(now);
  const sessionDate=marketSessionTradingDate(now)??lastCompletedSessionDate(now);
  const base:TopMoverPaperFeed={status:"unavailable",feed:"IEX",mode:"sampled-rest",ruleVersion:PAPER_RULE_VERSION,checkedAt:now.toISOString(),sessionDate,marketState:state,rankingAsOf:null,rows:[],coverage:null,refreshAfterSeconds:15,reason:null};
  if(!sessionDate)return {...base,status:"closed",reason:"The US exchange calendar is unavailable.",refreshAfterSeconds:300};
  let market:MarketMoversResult;
  try{market=await(deps.getMovers??(()=>getAlpacaMarketMovers(now)))();}catch{
    return state==="regular"?{...base,reason:"Market Movers ranking is unavailable."}:{...base,status:"closed",reason:"The market is outside regular hours. The last available ranking could not be retrieved.",refreshAfterSeconds:state==="pre-market"||state==="after-hours"?10:state==="overnight"?30:nextSessionRefresh(now)};
  }
  const rankNow=deps.now??new Date(),rankAge=rankNow.valueOf()-Date.parse(market.lastUpdated??"");
  const currentExtended=(state==="pre-market"||state==="after-hours"||state==="overnight")&&
    market.session===state&&market.sessionDate===sessionDate&&Number.isFinite(rankAge)&&rankAge>=-5000&&rankAge<=MAX_SIP_EXTENDED_RANK_AGE_MS;
  const lastAvailable=market.session==="last-completed"&&typeof market.sessionDate==="string"&&
    Number.isFinite(rankAge)&&rankAge>=-5000&&rankAge<=7*24*60*60_000;
  if(state!=="regular"){
    if(market.status!=="ok"||(!currentExtended&&!lastAvailable)){
      return {...base,status:"closed",sessionDate:market.sessionDate??sessionDate,reason:market.reason??"No verified extended-hours or last-available ranking is available.",refreshAfterSeconds:state==="pre-market"||state==="after-hours"?10:state==="overnight"?30:nextSessionRefresh(now)};
    }
    if(market.feed==="SIP"&&market.commonStocks?.status!=="ready"){
      return {...base,status:"closed",sessionDate:market.sessionDate,rankFeed:"SIP",rankingAsOf:market.lastUpdated,reason:market.commonStocks?.reason??"Common-stock classification is unavailable.",refreshAfterSeconds:state==="pre-market"||state==="after-hours"?10:state==="overnight"?30:nextSessionRefresh(now)};
    }
    const movers=(market.feed==="SIP"?market.commonStocks!.gainers:market.gainers).slice(0,25).filter(m=>symbolPattern.test(m.symbol)&&Number.isFinite(m.percentChange));
    const seen=new Set<string>();
    const rows:PaperObservation[]=movers.filter(m=>{if(seen.has(m.symbol))return false;seen.add(m.symbol);return true;}).map((m,i)=>({
      symbol:m.symbol,name:m.name,rank:i+1,dailyChangePct:m.percentChange,rankPrice:m.price,sessionDate:market.sessionDate!,
      trade:null,quote:null,features:null,
      reason:m.splitAdjusted?"Split-adjusted mover; raw candle comparability must be verified.":currentExtended
        ?"Extended-hours ranking only. Live paper signals are paused until regular-session IEX candles are available."
        :"Last available ranking only. Live paper signals are paused while the regular market is closed.",
    }));
    const refreshAfterSeconds=state==="pre-market"||state==="after-hours"?10:state==="overnight"?30:nextSessionRefresh(now);
    const reason=currentExtended
      ?state==="pre-market"?"Pre-market consolidated ranking. Paper signals remain paused until regular-session confirmation."
       :state==="after-hours"?"After-hours consolidated ranking. Paper signals remain paused; prices may be delayed."
       :"Overnight session. Showing the last available consolidated ranking; overnight indicative quotes are shown on individual charts."
      :"Market closed. Showing the last available consolidated ranking; paper signals are paused.";
    return {...base,status:"closed",sessionDate:market.sessionDate,rankFeed:market.feed,rankingAsOf:market.lastUpdated,
      coverage:market.feed==="IEX"?{eligible:market.coverage.eligibleCommonStocks,fresh:market.coverage.freshTrades}:null,
      rows,refreshAfterSeconds,reason};
  }
  const bounds=sessionBounds(sessionDate),auth=credentials(deps.env??process.env);
  if(!auth||!bounds)return {...base,reason:"Configured IEX credentials or the exchange session are unavailable."};
  const age=rankNow.valueOf()-Date.parse(market.checkedAt);
  if(market.status!=="ok"||market.session!=="regular"||market.sessionDate!==sessionDate||!Number.isFinite(age)||age< -5000||age>45_000||!Number.isFinite(rankAge)||rankAge< -5000||rankAge>MAX_SIP_RANK_AGE_MS)
    return {...base,reason:market.reason??"A fresh ranking for today's US session is unavailable."};
  if(market.feed==="SIP"&&market.commonStocks?.status!=="ready")return {...base,reason:market.commonStocks?.reason??"Common-stock classification is unavailable."};
  const movers=(market.feed==="SIP"?market.commonStocks!.gainers:market.gainers).slice(0,25).filter(m=>symbolPattern.test(m.symbol)&&Number.isFinite(m.percentChange));
  const seen=new Set<string>();
  const rows:PaperObservation[]=movers.filter(m=>{if(seen.has(m.symbol))return false;seen.add(m.symbol);return true;}).map((m,i)=>({
    symbol:m.symbol,name:m.name,rank:i+1,dailyChangePct:m.percentChange,rankPrice:m.price,sessionDate,
    trade:null,quote:null,features:null,reason:m.splitAdjusted?"Split-adjusted mover; raw candle comparability must be verified.":market.feed==="SIP"&&m.securityType!=="common-stock"?"Common-stock classification not verified; no paper signal.":!market.coverage.corporateActionsVerified?"Corporate-action coverage is not verified.":null,
  }));
  const common={...base,rankFeed:market.feed,rankingAsOf:market.lastUpdated,coverage:market.feed==="IEX"?{eligible:market.coverage.eligibleCommonStocks,fresh:market.coverage.freshTrades}:null};
  if(!rows.length)return {...common,status:"ready",refreshAfterSeconds:10,reason:"No verified gainers are available in the current ranking."};
  const symbols=rows.map(r=>r.symbol).sort(),fetcher=deps.fetcher??fetch;
  const production=deps.env===undefined&&deps.fetcher===undefined&&deps.getMovers===undefined&&deps.now===undefined;
  const end=Math.min(bounds.end,Math.floor(now.valueOf()/MINUTE)*MINUTE);
  const [snapshotResult, barResult] = await Promise.allSettled([
    snapshots(symbols,auth,fetcher,production),
    Promise.all([
      production?cachedCurrentBars(symbols,bounds.start):loadBars(symbols,bounds.start,end,auth,fetcher),
      (previousMarketSessionDate(now)?sessionBounds(previousMarketSessionDate(now)!):null)?(production?cachedWarmupBars(symbols,sessionBounds(previousMarketSessionDate(now)!)!.end-80*MINUTE,sessionBounds(previousMarketSessionDate(now)!)!.end):loadBars(symbols,sessionBounds(previousMarketSessionDate(now)!)!.end-80*MINUTE,sessionBounds(previousMarketSessionDate(now)!)!.end,auth,fetcher)):Promise.resolve({} as History),
    ]),
  ]);
  if(snapshotResult.status==="rejected"){
    const e=snapshotResult.reason;
    return {...common,rows:rows.map(r=>({...r,reason:r.reason??"IEX snapshots are unavailable; no paper signal."})),refreshAfterSeconds:30,
      reason:e instanceof Error&&e.message==="rate-limited"?"IEX request limit reached; extended backoff.":"IEX snapshots are unavailable."};
  }
  if(barResult.status==="rejected"){
    return {...common,rows:rows.map(r=>({...r,reason:r.reason??"Completed IEX candle history is unavailable; no paper signal."})),reason:"IEX candle history could not be verified.",refreshAfterSeconds:30};
  }
  const live=snapshotResult.value,[current,warmup]=barResult.value;
  const evaluated=deps.now??new Date();
  for(const row of rows){
    const snapshot=record(live[row.symbol]),trade=record(snapshot?.latestTrade),quote=record(snapshot?.latestQuote);
    const tradeAt=time(trade?.t),quoteAt=time(quote?.t);
    const tradeAge=tradeAt?evaluated.valueOf()-Date.parse(tradeAt):Infinity;
    const quoteAge=quoteAt?evaluated.valueOf()-Date.parse(quoteAt):Infinity;
    if(tradeAt&&positive(trade?.p)&&tradeAge>=-5000&&tradeAge<=MAX_LIVE_OBSERVATION_AGE_MS&&sessionTime(tradeAt,evaluated,sessionDate,bounds.start))row.trade={price:trade.p,at:tradeAt};
    if(quoteAt&&positive(quote?.bp)&&positive(quote?.ap)&&quote.ap>=quote.bp&&quoteAge>=-5000&&quoteAge<=MAX_LIVE_OBSERVATION_AGE_MS&&sessionTime(quoteAt,evaluated,sessionDate,bounds.start))row.quote={bid:quote.bp,ask:quote.ap,at:quoteAt};
    if(!row.reason){
      row.chartBars=(current[row.symbol]??[]).slice(-120);
      row.features=analyzeClosedBars(current[row.symbol]??[],warmup[row.symbol]??[],new Date(bounds.start).toISOString(),evaluated.valueOf());
      row.patternContext=analyzePatternTimeframes(current[row.symbol]??[],bounds.start,evaluated.valueOf());
    }
    if(!market.coverage.corporateActionsVerified)row.reason="Corporate-action coverage is not verified.";
  }
  if(!marketSessionOpen(evaluated)||marketSessionDate(evaluated)!==sessionDate)return {...common,status:"closed",rows:[],checkedAt:evaluated.toISOString(),marketState:marketSessionState(evaluated),reason:"The regular session has ended.",refreshAfterSeconds:nextSessionRefresh(evaluated)};
  return {...common,status:"ready",rows,checkedAt:evaluated.toISOString(),marketState:"regular",refreshAfterSeconds:PAPER_POLL_SECONDS,reason:null};
}
