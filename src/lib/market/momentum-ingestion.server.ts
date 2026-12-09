/** Bounded scheduled IEX research scan. No orders, alerts, or paid data. */
import {getCachedAlpacaMomentumUniverse,getAlpacaLatestMomentumBars,type MomentumUniverseResult,type LatestBarsResult} from "./alpaca-momentum-data.server";
import {getAlpacaMarketMovers,type MarketMoversResult} from "./alpaca-movers";
import {computeMomentumBaseline,type HistoricalMomentumSession,type HistoricalDailyBar} from "./momentum-baseline";
import {runMomentumAssessmentBatch,type MomentumBatchResult,type MomentumCandidateObservation} from "./momentum-scan.server";
import {readMomentumSignals} from "./momentum-store.server";
import {marketSessionDate,previousMarketSessionDate} from "../studio/market-session";
import {momentumScanSlot,regularSessionBounds} from "./momentum-scan-slot";
import {claimMomentumScan,completeMomentumScan,type ScanMetrics,type ScanResult} from "./momentum-scan-status.server";
import {DEFAULT_MOMENTUM_THRESHOLDS,type MomentumBar,type MomentumSessionContext} from "./momentum-engine";
export {momentumScanSlot} from "./momentum-scan-slot";
const MAX_UNIVERSE=10000,MINUTE=60000,MAX_MINUTE_BAR_PAGES=4;
export const MAX_CANDIDATES=12,MAX_DISCOVERY_CANDIDATES=50,MAX_HISTORY_CANDIDATES=30;
type Hist=Record<string,MomentumBar[]>;
type Prior=Record<string,HistoricalMomentumSession[]>;
type Daily=Record<string,HistoricalDailyBar[]>;
const symbolPattern=/^[A-Z][A-Z0-9.-]{0,14}$/;
function completed(bar:MomentumBar,now:Date){
 const t=Date.parse(bar.timestamp);return Number.isFinite(t)&&t%MINUTE===0&&t+MINUTE<=now.valueOf()&&now.valueOf()-t<=180000;
}
export function selectScanCandidates(bars:Record<string,MomentumBar>,now:Date,previous:string[]=[],limit=MAX_CANDIDATES,mode:"price"|"mixed"="mixed",prioritySymbols:string[]=[]):string[]{
 const ranked=Object.entries(bars).filter(([symbol,b])=>symbolPattern.test(symbol)&&completed(b,now)&&b.open>0&&b.close>0&&b.volume>0)
  .map(([symbol,b])=>({symbol,turnover:b.close*b.volume,priority:Math.abs(Math.log(b.close/b.open))*Math.log1p(b.close*b.volume)}))
  .sort((a,b)=>b.priority-a.priority||a.symbol.localeCompare(b.symbol));
 const cap=Math.min(MAX_DISCOVERY_CANDIDATES,Math.max(0,Math.floor(limit))),eligible=new Set(ranked.map(b=>b.symbol));
 const preferred=[...new Set(prioritySymbols.filter(s=>eligible.has(s)))].slice(0,Math.min(6,Math.floor(cap/3)));
 const retained=previous.filter(s=>eligible.has(s)&&!preferred.includes(s)).slice(0,Math.min(2,Math.floor(cap/3)));
 if(mode==="price"||cap<=MAX_CANDIDATES)return [...new Set([...preferred,...ranked.slice(0,Math.min(cap,MAX_CANDIDATES)-preferred.length).map(b=>b.symbol),...retained,...ranked.map(b=>b.symbol)])].slice(0,cap);
 const active=cap>MAX_CANDIDATES?ranked.slice().sort((a,b)=>b.turnover-a.turnover||a.symbol.localeCompare(b.symbol)):[];
 const directional=ranked.filter(b=>!preferred.includes(b.symbol)&&!retained.includes(b.symbol)).slice(0,Math.min(cap,MAX_CANDIDATES)-retained.length-preferred.length-(active.length?2:0)).map(b=>b.symbol);
 const activeFirst=active.filter(b=>!preferred.includes(b.symbol)&&!directional.includes(b.symbol)&&!retained.includes(b.symbol)).slice(0,2).map(b=>b.symbol);
 return [...new Set([...preferred,...activeFirst,...directional,...retained,...ranked.slice(0,10).map(b=>b.symbol),...active.slice(0,6).map(b=>b.symbol),...ranked.map(b=>b.symbol)])].slice(0,cap);
}
/** Current-session coverage screen; no older bar may substitute for a missing minute. */
export function selectHistoryCandidates(symbols:string[],current:Hist,now:Date):string[]{
 return [...new Set(symbols)].slice(0,MAX_DISCOVERY_CANDIDATES).filter(symbol=>{
  const bars=current[symbol]??[],latest=bars.at(-1);
  if(!latest||!completed(latest,now)||latest.close<DEFAULT_MOMENTUM_THRESHOLDS.minPrice||bars.length<6)return false;
  const tail=bars.slice(-6);
  return tail.every((bar,i)=>i===0||Date.parse(bar.timestamp)-Date.parse(tail[i-1].timestamp)===MINUTE);
 }).slice(0,MAX_HISTORY_CANDIDATES);
}
export function buildScannerObservations(symbols:string[],current:Hist,history:Prior,daily:Daily,splitSymbols:string[],now:Date,premarket:Hist={}):MomentumCandidateObservation[]{
 const date=marketSessionDate(now),bounds=date?regularSessionBounds(date):null;
 if(!date||!bounds)return [];
 const excluded=new Set(splitSymbols);
 const dates:string[]=[];let previous=previousMarketSessionDate(now);
 for(let i=0;i<5&&previous;i++){dates.push(previous);previous=previousMarketSessionDate(new Date(previous+"T17:00:00Z"));}
 const result:MomentumCandidateObservation[]=[];
 for(const symbol of symbols){
  const bars=current[symbol]??[],latest=bars.at(-1);
  if(excluded.has(symbol)||!latest||!completed(latest,now))continue;
  const minute=(Date.parse(latest.timestamp)-bounds.start)/MINUTE;
  if(!Number.isInteger(minute)||minute<5||minute>=390)continue;
  const prior=[...new Map((history[symbol]??[]).map(s=>[s.sessionDate,s])).values()].filter(s=>{const b=regularSessionBounds(s.sessionDate);return b&&b.end-b.start>minute*MINUTE;});
  const baseline=computeMomentumBaseline(date,minute,prior,daily[symbol]??[],{lookbackSessions:7,minimumSamples:5});
  if(baseline.status!=="ok")continue;
  const dailyClose=(n:number)=>{
   const price=(daily[symbol]??[]).find(b=>b.sessionDate===dates[n-1])?.close;
   return price&&Number.isFinite(price)&&price>0?latest.close/price-1:null;
  };
  const pre=(premarket[symbol]??[]).filter(b=>Date.parse(b.timestamp)>=bounds.start-330*MINUTE&&Date.parse(b.timestamp)+MINUTE<=bounds.start&&b.open>0&&b.close>0&&b.volume>0);
  const sessionContext:MomentumSessionContext={return2d:dailyClose(2),return5d:dailyClose(5),premarket:pre.length?{observedBars:pre.length,volume:pre.reduce((sum,b)=>sum+b.volume,0),returnFromFirstTrade:pre.length>1?pre.at(-1)!.close/pre[0].open-1:null,lastAt:new Date(Date.parse(pre.at(-1)!.timestamp)+MINUTE).toISOString()}:null};
  result.push({symbol,sessionContext,sessionStartTimestamp:new Date(bounds.start).toISOString(),sessionBars:bars,warmupBars:(history[symbol]??[]).find(s=>s.sessionDate===dates[0])?.bars.slice(-80)??[],baseline,spreadBps:null,maxBarAgeSeconds:180});
 }
 return result;
}
type Env=Record<string,string|undefined>;
type Auth={key:string;secret:string};
type ProviderDeps={env?:Env;fetcher?:typeof fetch};
const record=(v:unknown):Record<string,unknown>|null=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;
const pos=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>0;
async function ask(path:string,params:Record<string,string>,auth:Auth,fetcher:typeof fetch,maxBytes=2_000_000){
 const url=new URL("https://data.alpaca.markets"+path);
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
 const response=await fetcher(url,{headers:{"APCA-API-KEY-ID":auth.key,"APCA-API-SECRET-KEY":auth.secret,Accept:"application/json"},cache:"no-store",redirect: "manual",signal:AbortSignal.timeout(8000)});
 if(!response.ok||!response.body){await response.body?.cancel();throw new Error("Provider unavailable");}
 const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let size=0,body="";
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>maxBytes){await reader.cancel();throw Error("Response too large");}body+=decoder.decode(r.value,{stream:true});}return record(JSON.parse(body+decoder.decode()));}finally{reader.releaseLock();}
}
function parseBar(v:unknown):MomentumBar|null{
 const r=record(v);if(!r||typeof r.t!=="string"||!Number.isFinite(Date.parse(r.t))||!pos(r.o)||!pos(r.h)||!pos(r.l)||!pos(r.c)||!pos(r.v)||!Number.isSafeInteger(r.v)||r.h<Math.max(r.o,r.c)||r.l>Math.min(r.o,r.c))return null;
 return {timestamp:new Date(r.t).toISOString(),open:r.o,high:r.h,low:r.l,close:r.c,volume:r.v};
}
async function minuteBars(symbols:string[],start:number,end:number,auth:Auth,fetcher:typeof fetch,feed:"iex"|"sip"="iex"):Promise<Hist>{
 const params={symbols:symbols.join(","),timeframe:"1Min",start:new Date(start).toISOString(),end:new Date(feed==="sip"?end-1:end).toISOString(),limit:"10000",feed,adjustment:"raw",sort:"asc"};
 const collected:Record<string,unknown[]>=Object.create(null);
 let pageToken:string|null=null,complete=false;
 for(let page=0;page<MAX_MINUTE_BAR_PAGES;page++){
  const payload=await ask("/v2/stocks/bars",{...params,...(pageToken?{page_token:pageToken}:{})},auth,fetcher,feed==="sip"?256000:2000000);
  const raw=record(payload?.bars);if(!raw)throw Error("Incomplete provider history");
  for(const symbol of symbols){
   const rows=raw[symbol];if(rows===undefined)continue;
   if(!Array.isArray(rows)||rows.length>391)throw Error("Invalid provider minute-bar page");
   const prior=collected[symbol]??[];
   if(prior.length+rows.length>391)throw Error("Provider minute-bar count exceeded a regular session");
   prior.push(...rows);collected[symbol]=prior;
  }
  const next=payload?.next_page_token;
  if(next===null){complete=true;break;}
  if(typeof next!=="string"||!next.trim())throw Error("Invalid provider pagination token");
  pageToken=next;
 }
 if(!complete)throw Error("Provider minute-bar history exceeded the bounded page limit");
 const result:Hist={};
 for(const symbol of symbols){
  const rows=collected[symbol]??[];if(rows.length>391)continue;
  const bars=rows.map(parseBar);
  if(bars.some(b=>!b))continue;
  const filtered=(bars as MomentumBar[]).filter(b=>{const t=Date.parse(b.timestamp);return t>=start&&t+MINUTE<=end&&t%MINUTE===0;}).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
  if(new Set(filtered.map(b=>b.timestamp)).size===filtered.length)result[symbol]=filtered;
 }
 return result;
}
/** Only closed, delayed SIP minutes. No live consolidated subscription. */
export async function loadDelayedOutcomeBars(symbols:string[],start:number,end:number,now:Date,deps:ProviderDeps={}):Promise<Hist>{
 const env=deps.env??process.env;
 if(!env.ALPACA_API_KEY||!env.ALPACA_API_SECRET||!symbols.length||symbols.length>12||symbols.some(s=>!symbolPattern.test(s))||
 !Number.isFinite(start)||!Number.isFinite(end)||start%MINUTE!==0||end%MINUTE!==0||end<=start||end-start>15*MINUTE||now.valueOf()-end<15*MINUTE)throw Error("Invalid or immature outcome request");
 return minuteBars(symbols,start,end,{key:env.ALPACA_API_KEY,secret:env.ALPACA_API_SECRET},deps.fetcher??fetch,"sip");
}
async function dailyBars(symbols:string[],dates:string[],date:string,auth:Auth,fetcher:typeof fetch):Promise<Daily>{
 const payload=await ask("/v2/stocks/bars",{symbols:symbols.join(","),timeframe:"1Day",start:dates.at(-1)+"T00:00:00Z",end:date+"T00:00:00Z",limit:"1000",feed:"iex",adjustment:"raw",sort:"asc"},auth,fetcher);
 const raw=record(payload?.bars);if(!raw||payload?.next_page_token!==null)throw Error("Incomplete daily data");
 const result:Daily={};
 for(const symbol of symbols){
  const rows=raw[symbol];if(!Array.isArray(rows)||rows.length>15)continue;
  const seen=new Set<string>();const valid:HistoricalDailyBar[]=[];
  for(const v of rows){const r=record(v),b=parseBar(v);if(!b)continue;const sessionDate=marketSessionDate(new Date(b.timestamp));if(!sessionDate||!dates.includes(sessionDate)||seen.has(sessionDate))continue;seen.add(sessionDate);valid.push({sessionDate,close:b.close,volume:b.volume,vwap:pos(r?.vw)?r.vw:null});}
  result[symbol]=valid;
 }
 return result;
}
async function splitCheck(symbols:string[],earliest:string,date:string,auth:Auth,fetcher:typeof fetch){
 const processStart=new Date(Date.parse(earliest+"T00:00:00Z")-30*86400000).toISOString().slice(0,10);
 const response=await ask("/v1/corporate-actions",{symbols:symbols.join(","),types:"forward_split,reverse_split",region:"us",start:processStart,end:date,limit:"1000",sort:"asc"},auth,fetcher,256000);
 const actions=record(response?.corporate_actions);if(!actions||response?.next_page_token!==null)throw Error("Incomplete corporate action data");
 const flagged=new Set<string>();
 for(const type of ["forward_splits","reverse_splits"]){
  const rows=actions[type]??[];if(!Array.isArray(rows))throw Error("Invalid corporate actions");
  for(const value of rows){const r=record(value);if(!r||typeof r.ex_date!=="string"||typeof r.symbol!=="string")throw Error("Invalid split");
   if(symbols.includes(r.symbol)&&r.ex_date>=earliest&&r.ex_date<=date)flagged.add(r.symbol);}
 }
 return [...flagged];
}
/** Screen up to 50 fresh symbols, build baselines for up to 30, and fully assess 12. The active universe is scanned in bounded IEX batches. */
export async function fetchMomentumObservations(symbols:string[],now:Date,deps:ProviderDeps={}):Promise<MomentumCandidateObservation[]>{
 const date=marketSessionDate(now),bounds=date?regularSessionBounds(date):null,env=deps.env??process.env,fetcher=deps.fetcher??fetch;
 if(!date||!bounds||!env.ALPACA_API_KEY||!env.ALPACA_API_SECRET||!symbols.length||symbols.length>MAX_DISCOVERY_CANDIDATES||symbols.some(s=>!symbolPattern.test(s))||new Set(symbols).size!==symbols.length)return [];
 const auth={key:env.ALPACA_API_KEY,secret:env.ALPACA_API_SECRET};
 const dates:string[]=[];let prior=previousMarketSessionDate(now);
 for(let i=0;i<7&&prior;i++){dates.push(prior);prior=previousMarketSessionDate(new Date(prior+"T17:00:00Z"));}
 if(dates.length<5)return [];
 const end=Math.min(bounds.end,Math.floor(now.valueOf()/MINUTE)*MINUTE);
 const flagged=await splitCheck(symbols,dates.at(-1)!,date,auth,fetcher);
 const unsplit=symbols.filter(s=>!flagged.includes(s));if(!unsplit.length)return [];
 const current=await minuteBars(unsplit,bounds.start,end,auth,fetcher);
 const eligible=selectHistoryCandidates(unsplit,current,now);if(!eligible.length)return [];
 const history:Prior=Object.fromEntries(eligible.map(s=>[s,[]]));
 const [daily,premarket]=await Promise.all([dailyBars(eligible,dates,date,auth,fetcher),minuteBars(eligible,bounds.start-330*MINUTE,bounds.start,auth,fetcher).catch(()=>({} as Hist))]);
 for(let i=0;i<dates.length;i+=3){
  const group=dates.slice(i,i+3);
  const loaded=await Promise.allSettled(group.map(async sessionDate=>{
   const session=regularSessionBounds(sessionDate);if(!session)throw Error("Calendar unavailable");
   return {sessionDate,sessionStartTimestamp:new Date(session.start).toISOString(),bars:await minuteBars(eligible,session.start,session.end,auth,fetcher)};
  }));
  for(const item of loaded){if(item.status!=="fulfilled")continue;const session=item.value;for(const s of eligible)if(session.bars[s]?.length)history[s].push({sessionDate:session.sessionDate,sessionStartTimestamp:session.sessionStartTimestamp,bars:session.bars[s]});}
 }
 return buildScannerObservations(eligible,current,history,daily,flagged,now,premarket).slice(0,MAX_CANDIDATES);
}
type Deps={
 clock?:()=>Date;claim?:(slot:string)=>Promise<"claimed"|"already-run"|"unavailable">;complete?:(slot:string,metrics:ScanMetrics)=>Promise<boolean>;
 loadUniverse?:()=>Promise<MomentumUniverseResult>;loadLatest?:(symbols:string[],start:string)=>Promise<LatestBarsResult>;
 previous?:(date:string)=>Promise<string[]>;observations?:(symbols:string[],now:Date)=>Promise<MomentumCandidateObservation[]>;loadMovers?:()=>Promise<MarketMoversResult>;assess?:(observations:MomentumCandidateObservation[])=>Promise<MomentumBatchResult>;
};
export async function runMarketMomentumScan(deps:Deps={}):Promise<ScanResult>{
 const now=deps.clock?.()??new Date(),slot=momentumScanSlot(now);
 if(!slot)return {status:"closed"};
 const grant=await (deps.claim??claimMomentumScan)(slot).catch(()=>"unavailable" as const);
 if(grant!=="claimed")return {status:grant};
 const metrics:ScanMetrics={status:"unavailable",universe:0,requested:0,fresh:0,candidates:0,assessed:0,detected:0,stored:0};
 try{
  const date=marketSessionDate(now)!,bounds=regularSessionBounds(date)!;
  const directory=await (deps.loadUniverse??getCachedAlpacaMomentumUniverse)();
  if(directory.status==="ok"){
   // Scan the full supported US common-equity universe. Rotate only if it exceeds the hard safety cap.
   const offset=Math.floor(Date.parse(slot)/(15*MINUTE))*MAX_UNIVERSE%Math.max(1,directory.symbols.length);
   const baseSymbols=directory.symbols.length<=MAX_UNIVERSE?directory.symbols:[...directory.symbols.slice(offset),...directory.symbols.slice(0,offset)].slice(0,MAX_UNIVERSE);
   let prioritySymbols:string[]=[];
   try{const movers=await(deps.loadMovers??(()=>getAlpacaMarketMovers(now)))();if(movers.status==="ok"&&movers.feed==="SIP"&&movers.commonStocks?.status==="ready")prioritySymbols=movers.commonStocks.gainers.slice(0,50).map(row=>row.symbol);}catch{/* The full universe scan remains available if SIP ranking is down. */}
   const symbols=[...new Set([...prioritySymbols,...baseSymbols])].slice(0,MAX_UNIVERSE);
   metrics.universe=Math.max(directory.symbols.length,symbols.length);
   metrics.requested=symbols.length;
   if(symbols.length){
    const latest=await (deps.loadLatest??((s,start)=>getAlpacaLatestMomentumBars(s,start,{clock:()=>now})))(symbols,new Date(bounds.start).toISOString());
    if(latest.status==="ok"){
     metrics.fresh=Object.values(latest.freshBars).filter(b=>completed(b,now)).length;
     const previous=await (deps.previous??(async d=>{const stored=await readMomentumSignals();return stored.status==="ready"&&stored.sessionDate===d?stored.signals.map(s=>s.symbol):[];}))(date);
     const candidates=selectScanCandidates(latest.freshBars,now,previous,MAX_DISCOVERY_CANDIDATES,"mixed",prioritySymbols);
     metrics.candidates=Math.min(MAX_CANDIDATES,candidates.length);
     const observations=await (deps.observations??fetchMomentumObservations)(candidates,now);
     const result=await (deps.assess??(o=>runMomentumAssessmentBatch(o,{clock:()=>now})))(observations.slice(0,MAX_CANDIDATES));
     metrics.assessed=result.assessed;metrics.detected=result.detected;metrics.stored=result.stored;
     metrics.status=result.status==="unavailable"?"unavailable":result.status==="partial"||metrics.assessed<metrics.candidates||latest.invalidCount>0||metrics.fresh===0?"partial":"completed";
    }
   }else metrics.status="completed";
  }
 }catch{metrics.status="unavailable";}
 const saved=await (deps.complete??completeMomentumScan)(slot,metrics).catch(()=>false);
 return {...metrics,slot,status:saved?metrics.status:"unavailable"};
}
