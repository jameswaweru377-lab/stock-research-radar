import {listingFilterParams,defaultListingFilters,type ListingFilters} from "./listing-browser";
import type {SinceRow} from "./ewom-since";
import {getCloudflareContext} from "@opennextjs/cloudflare";
import type {SnapshotPage,SnapshotScreen,SnapshotLookup,EtfSnapshotPage} from "./listing-snapshot";
import {isScreenerTrendKey} from "../studio/market-table-metrics";
import {encodeFilters,type MarketQuery} from "../studio/market-screener";
type ListingsService={fetch(request:Request):Promise<Response>};
function serviceBinding():ListingsService|undefined{
 try{return (getCloudflareContext().env as unknown as {MARKET_LISTINGS?:ListingsService}).MARKET_LISTINGS;}catch{return undefined;}
}
async function read<T extends SnapshotPage|SnapshotScreen|SnapshotLookup>(params:URLSearchParams,binding=serviceBinding()):Promise<T|null>{
 if(!binding)return null;
 for(let attempt=0;attempt<2;attempt++){
 const signal=AbortSignal.timeout(3000);
 try{
  const response=await binding.fetch(new Request("https://market-listings.internal/listings?"+params,{signal}));
  if(response.status>=500){await response.body?.cancel();if(attempt===0)continue;return null;}
  if(!response.ok||Number(response.headers.get("content-length"))>256_000){await response.body?.cancel();return null;}
  const result=await response.json() as T;
  if(result.version!==1||!Number.isFinite(Date.parse(result.generatedAt))||!/^\d{4}-\d{2}-\d{2}$/.test(result.session)||!Number.isSafeInteger(result.total)||result.total<1)return null;
  if(params.get("mode")==="history"){if(!("table" in result)||!Array.isArray(result.table?.rows)||result.table.rows.length>50)return null;}
  else if(!("rows" in result)||!Array.isArray(result.rows)||result.rows.length>30)return null;
  if(params.get("mode")==="etfs"){const etf=result as Partial<EtfSnapshotPage>;if(etf.etfVersion!==1||typeof etf.etfTotal!=="number"||!Number.isSafeInteger(etf.etfTotal)||etf.etfTotal<0||!Array.isArray(etf.rows)||etf.rows.some(row=>row.etf!==true))return null;}
  if(params.has("symbols")||params.has("peer")){
   const requested=new Set((params.get("peer")??params.get("symbols")??"").split(","));
   if(!("lookupVersion" in result)||result.lookupVersion!==2||!("rows" in result)||result.rows.some(row=>!requested.has(row.symbol)))return null;
   if(params.has("peer")&&(!("peers" in result)||!Array.isArray(result.peers)||result.peers.length>8))return null;
  }
  return result;
 }catch(error){if(attempt===0&&(signal.aborted|| (error instanceof Error && (error.name==="TimeoutError"||error.name==="AbortError"))))continue;return null;}
 }
 return null;
}
export const readListingPage=(q:string,page:number,binding=serviceBinding(),sort?:{by:string;dir:string},filters:ListingFilters=defaultListingFilters)=>read<SnapshotPage>(new URLSearchParams({q,page:String(page),...(sort?{by:sort.by,dir:sort.dir}:{}),...listingFilterParams(filters)}),binding);
export const readEtfListings=(q:string,page:number,sort:import("./listing-browser").ListingSort,binding=serviceBinding(),all=false)=>read<EtfSnapshotPage>(new URLSearchParams({mode:"etfs",q,page:String(page),by:sort.key,dir:sort.asc?"asc":"desc",...(all?{all:"1"}:{})}),binding);
export const readListingScreen=async(query:MarketQuery,binding=serviceBinding())=>{
 const snapshot=await read<SnapshotScreen>(new URLSearchParams({mode:"history",q:query.q,page:String(query.page),list:query.preset,view:query.view,exchange:query.exchange,...(query.sort?{sort:query.sort,dir:query.direction}:{}),...(query.filters?.length?{f:encodeFilters(query.filters)}:{})}),binding);
 // During a staggered Worker rollout, an old reader could ignore a new filter.
 return query.filters.some(filter=>isScreenerTrendKey(filter.key))&&!snapshot?.trendCoverage?null:snapshot;
};

const validSymbol=(s:string)=>/^[A-Z][A-Z0-9.-]{0,14}$/.test(s);
export const readListingSymbols=(symbols:readonly string[],binding=serviceBinding())=>{
 const unique=[...new Set(symbols)];
 if(!unique.length||unique.length>30||unique.some(s=>!validSymbol(s)))return Promise.resolve(null);
 return read<SnapshotLookup>(new URLSearchParams({symbols:unique.join(",")}),binding);
};
export async function readPortfolioSnowflake(symbols:readonly string[],binding=serviceBinding()){
 if(!symbols.length||symbols.length>30||symbols.some(s=>!validSymbol(s)))return null;
 const lookup=await read<SnapshotLookup>(new URLSearchParams({mode:"portfolio-evidence",symbols:symbols.join(",")}),binding);
 const evidence=lookup?.portfolioEvidence;
 if(!lookup||!evidence||evidence.session!==lookup.session||evidence.generatedAt!==lookup.generatedAt||!evidence.issuers||Object.keys(evidence.issuers).some(s=>!symbols.includes(s)))return null;
 return evidence;
}
export const readListingDetails=(symbol:string,binding=serviceBinding())=>validSymbol(symbol)?read<SnapshotLookup>(new URLSearchParams({peer:symbol}),binding):Promise.resolve(null);

/** Long-term momentum leaders saved by the listings worker once per completed session. */
export async function readMomentumLeaders(binding=serviceBinding()):Promise<import("./momentum-leaders").MomentumLeadersFile|null>{
 if(!binding)return null;
 try{
  const response=await binding.fetch(new Request("https://market-listings.internal/momentum",{signal:AbortSignal.timeout(4000)}));
  if(!response.ok||Number(response.headers.get("content-length"))>2_000_000){await response.body?.cancel();return null;}
  const file=await response.json() as import("./momentum-leaders").MomentumLeadersFile;
  return file?.version===1&&/^\d{4}-\d{2}-\d{2}$/.test(file.session)&&Array.isArray(file.rows)&&file.rows.length<=500?file:null;
 }catch{return null;}
}

/** Strong but down list saved by the listings worker once per completed session. */
export async function readStrongButDown(binding=serviceBinding()):Promise<import("./strong-but-down").StrongButDownFile|null>{
 if(!binding)return null;
 try{
  const response=await binding.fetch(new Request("https://market-listings.internal/strong-but-down",{signal:AbortSignal.timeout(4000)}));
  if(!response.ok||Number(response.headers.get("content-length"))>2_000_000){await response.body?.cancel();return null;}
  const file=await response.json() as import("./strong-but-down").StrongButDownFile;
  return file?.version===1&&/^\d{4}-\d{2}-\d{2}$/.test(file.session)&&Array.isArray(file.rows)&&file.rows.length<=500?file:null;
 }catch{return null;}
}

/** Strong and rising list saved by the listings worker once per completed session. */
export async function readStrongRising(binding=serviceBinding()):Promise<import("./strong-rising").StrongRisingFile|null>{
 if(!binding)return null;
 try{
  const response=await binding.fetch(new Request("https://market-listings.internal/strong-rising",{signal:AbortSignal.timeout(4000)}));
  if(!response.ok||Number(response.headers.get("content-length"))>2_000_000){await response.body?.cancel();return null;}
  const file=await response.json() as import("./strong-rising").StrongRisingFile;
  return file?.version===1&&/^\d{4}-\d{2}-\d{2}$/.test(file.session)&&Array.isArray(file.rows)&&Array.isArray(file.tiny)&&file.rows.length<=500&&file.tiny.length<=200?file:null;
 }catch{return null;}
}

/** Symbols of every Strong company (see strong-but-down.ts), saved once per completed session. Empty when not ready. */
async function strongFile(binding:ReturnType<typeof serviceBinding>){
 if(!binding)return null;
 try{
  const response=await binding.fetch(new Request("https://market-listings.internal/strong-set",{signal:AbortSignal.timeout(4000)}));
  if(!response.ok||Number(response.headers.get("content-length"))>1_000_000){await response.body?.cancel();return null;}
  const file=await response.json() as import("./strong-but-down").StrongSetFile;
  return file?.version===1&&Array.isArray(file.symbols)&&file.symbols.length<=5000?file:null;
 }catch{return null;}
}
const symbolOk=(s:unknown):s is string=>typeof s==="string"&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(s);
export async function readStrongSet(binding=serviceBinding()):Promise<string[]>{
 return (await strongFile(binding))?.symbols.filter(symbolOk)??[];
}
/** Dated membership only; do not use the saved day winners or dip-window subset as the universe. */
export async function readStrongMembership(binding=serviceBinding()){
 const file=await strongFile(binding);
 return file&&typeof file.session==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(file.session)
  ?{session:file.session,symbols:[...new Set(file.symbols.filter(symbolOk))]}:null;
}
/** What the Home page needs from the strong-company file: falls over 2 days, 5 days and a month, and the last session's top five risers and fallers. Empty when not ready. */
export async function readStrongSnapshot(binding=serviceBinding()):Promise<{session:string|null;windows:import("./strong-but-down").StrongWindowRow[];day:{up:import("./strong-but-down").StrongDayRow[];down:import("./strong-but-down").StrongDayRow[]}}>{
 const file=await strongFile(binding),rows=file?.rows;
 const num=(x:unknown)=>typeof x==="number"&&Number.isFinite(x)?x:null;
 const windows=Array.isArray(rows)&&rows.length<=1000?rows.flatMap(r=>symbolOk(r?.symbol)&&typeof r.name==="string"&&(num(r.price)??0)>0&&(num(r.marketCap)??0)>0
  ?[{symbol:r.symbol,name:r.name.slice(0,80),price:r.price,marketCap:r.marketCap,swings:r.swings==="calm"||r.swings==="medium"||r.swings==="big"?r.swings:null,revenueGrowth:num(r.revenueGrowth),d2:num(r.d2),d5:num(r.d5),m1:num(r.m1)}]:[]):[];
 const side=(list:unknown)=>Array.isArray(list)?list.slice(0,5).flatMap(r=>symbolOk(r?.symbol)&&typeof r.name==="string"&&(num(r.price)??0)>0&&num(r.percentChange)!==null?[{symbol:r.symbol,name:r.name.slice(0,80),price:r.price,percentChange:r.percentChange}]:[]):[];
 return {session:typeof file?.session==="string"?file.session:null,windows,day:{up:side(file?.day?.up),down:side(file?.day?.down)}};
}

/** Cheap, liquid stocks and their distance from the 1-year low, saved once per completed session. Null when not ready. */
export async function readCheapStocks(binding=serviceBinding()):Promise<import("./cheap-stocks").CheapFile|null>{
 if(!binding)return null;
 try{
  const response=await binding.fetch(new Request("https://market-listings.internal/cheap-stocks",{signal:AbortSignal.timeout(4000)}));
  if(!response.ok||Number(response.headers.get("content-length"))>2_000_000){await response.body?.cancel();return null;}
  const file=await response.json() as import("./cheap-stocks").CheapFile;
  return file?.version===1&&/^\d{4}-\d{2}-\d{2}$/.test(file.session)&&Array.isArray(file.rows)&&file.rows.length<=500?file:null;
 }catch{return null;}
}

/** Stable bounded reader for facts shared by symbol views and future notifications. */
export async function readListingFacts(symbols:readonly string[]){
 const snapshot=await readListingSymbols(symbols);
 return snapshot?{session:snapshot.session,source:snapshot.source,asOf:snapshot.generatedAt,marketContext:snapshot.marketContext,rows:snapshot.rows.map(({symbol,name,facts})=>({symbol,name,facts}))}:null;
}

export const readListingMovers=(side:"gainers"|"losers",binding=serviceBinding())=>read<SnapshotPage>(new URLSearchParams({mode:"movers",side}),binding);

/** EWOM quality rank for one stock (monthly; pre-registered and tested, see docs/EWOM_FULL_MARKET_TEST_PREREGISTRATION.md). */
export type QualityRank={asof:string;month:string;stocks:number;tier:string;signalLabels:Record<string,string>;
 forward:{score?:{n:number;mean:number|null;t:number|null;right_direction?:number};top20?:{n:number;mean:number|null;t:number|null;right_direction?:number};months:unknown[]};
 row:{score:number|null;industry:string;cohorts?:Record<string,{scope:"market"|"industry";n:number;fallback:boolean}>;signals:Record<string,number>;raw?:QualityRaw|null}|null;reason?:string|null;eligible?:number;since?:SinceRow|null;sinceUpdatedAt?:string|null};
export type QualityRaw={pe:number|null;revenue_growth:number|null;trend_12_1:number|null;op_margin_on_assets:number|null};
export async function readQualityRank(symbol:string,binding=serviceBinding()):Promise<QualityRank|null>{
 if(!binding||!validSymbol(symbol))return null;
 try{
  const response=await binding.fetch(new Request("https://market-listings.internal/ewom?symbol="+encodeURIComponent(symbol),{signal:AbortSignal.timeout(4000)}));
  if(!response.ok){await response.body?.cancel();return null;}
  const data=await response.json() as QualityRank&{status?:string};
  return data?.status==="ok"&&/^\d{4}-\d{2}-\d{2}$/.test(data.asof)?data:null;
 }catch{return null;}
}

/** listed: false for a ranked company too small for the list (v3: under $2B); cap: market value at the ranking date. */
export type QualityListRow={symbol:string;name:string;score:number;industry:string;price:number|null;change:number|null;cohorts?:Record<string,{scope:"market"|"industry";n:number;fallback:boolean}>;signals:Record<string,number>;raw:QualityRaw|null;since?:SinceRow|null;listed?:boolean;cap?:number|null;belowAverage?:boolean;belowAverageNow?:boolean};
export type QualityList={asof:string;month:string;generatedAt?:string;publishedAt?:string|null;/** Set when share counts were put on one split basis. */ shareBasis?:string;stocks:number;tier:string;session:string|null;signalLabels:Record<string,string>;
 forward:{score?:{n:number;mean:number|null;t:number|null;right_direction?:number};top20?:{n:number;mean:number|null;t:number|null;right_direction?:number}};eligible?:number;
 /** Diversified selection: up to 20; a shorter array is a real shortfall. */ selectedTop?:string[];
 /** The selection the month before, recomputed by the same method using that month's data. */ previousTop?:{month:string;asof:string;symbols:string[]}|null;rows:QualityListRow[]};
/** Every ranked stock (monthly EWOM quality rank), best first. */
export async function readQualityList(binding=serviceBinding()):Promise<QualityList|null>{
 if(!binding)return null;
 try{
  const response=await binding.fetch(new Request("https://market-listings.internal/ewom/list",{signal:AbortSignal.timeout(8000)}));
  if(!response.ok||Number(response.headers.get("content-length"))>6_000_000){await response.body?.cancel();return null;}
  const data=await response.json() as QualityList&{status?:string};
  return data?.status==="ok"&&Array.isArray(data.rows)&&data.rows.length<=20000?data:null;
 }catch{return null;}
}

export type RankedTrackView={track:import("./ranked-track").TrackFile;totals:ReturnType<typeof import("./ranked-track").trackTotals>;published?:import("./published-record").PublishedRecord|null};
/** Live track record of the Ranked top 20 (paper portfolio), from the listings worker. */
export async function readRankedTrack(binding=serviceBinding()):Promise<RankedTrackView|null>{
 if(!binding)return null;
 try{
  const response=await binding.fetch(new Request("https://market-listings.internal/ranked/track",{signal:AbortSignal.timeout(6000)}));
  if(!response.ok||Number(response.headers.get("content-length"))>4_000_000){await response.body?.cancel();return null;}
  const data=await response.json() as RankedTrackView&{status?:string};
  return data?.status==="ok"&&data.track?.version===1&&Array.isArray(data.track.periods)?{track:data.track,totals:data.totals,published:data.published??null}:null;
 }catch{return null;}
}
