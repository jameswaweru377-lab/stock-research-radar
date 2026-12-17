import {fetchWithoutRedirect} from '../fetch-without-redirect';
/** Owner-only, one-page historical research: no streaming, order or trading APIs.
 * Free historical SIP must end at least 15 minutes in the past. We require
 * 16 minutes AND only completed 5-minute intervals for both data feeds.
 * https://docs.alpaca.markets/us/docs/market-data-faq
 * https://docs.alpaca.markets/us/reference/stockbarsingle-1
 * https://docs.alpaca.markets/us/reference/stocktradesingle-1
 * https://docs.alpaca.markets/us/reference/stockquotesingle-1
 */
import {createHash} from 'node:crypto';
import { marketSessionDate, marketSessionOpen } from '../studio/market-session';

const LIMIT=100, MAX_BYTES=256_000, MINUTE=60_000, DAY=86_400_000, INTERVAL=5*MINUTE, LAG=16*MINUTE;
const symbolPattern=/^[A-Z][A-Z0-9.-]{0,9}$/;
const utcStamp=/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?Z$/;
const ny=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const kinds=['bars','trades','quotes'] as const;
const sessions=['regular','pre-market','after-hours'] as const;
const feeds=['iex','sip'] as const;
const queryKeys=['symbol','kind','session','date','feed'] as const;
export type HistoricalQuery={symbol:string;kind:typeof kinds[number];session:typeof sessions[number];date:string;feed:typeof feeds[number]};
export type HistoricalWindow={start:string;endExclusive:string;completeSession:boolean};
export type HistoricalBar={kind:'bars';asOf:string;open:number;high:number;low:number;close:number;volume:number|null;vwap:number|null;tradeCount:number|null};
export type HistoricalTrade={kind:'trades';asOf:string;price:number;size:number;exchange:string|null;conditions:string[]|null;tradeId:string|null;tape:string|null};
export type HistoricalQuote={kind:'quotes';asOf:string;bid:number|null;ask:number|null;bidSize:number|null;askSize:number|null;bidExchange:string|null;askExchange:string|null;spread:number|null};
export type HistoricalRow=HistoricalBar|HistoricalTrade|HistoricalQuote;
export type HistoricalResearchResult=HistoricalQuery&{status:'ok'|'partial'|'empty'|'disabled'|'unavailable';source:'Alpaca Market Data API';currency:'USD';adjustmentMethod:'raw';window:HistoricalWindow|null;retrievedAt:string|null;hasMore:boolean;reason:string;rows:HistoricalRow[]};
type Env=Record<string,string|undefined>;
type FetchDeps={env?:Env;fetcher?:typeof fetch;now?:Date;clock?:()=>Date};
const record=(value:unknown):Record<string,unknown>|null=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
const positive=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>0&&value<=Number.MAX_SAFE_INTEGER;
const count=(value:unknown):number|null=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
const code=(value:unknown):string|null=>typeof value==='string'&&/^[A-Z0-9]$/.test(value)?value:null;
const validDay=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const member=<T extends string>(value:unknown,items:readonly T[]):value is T=>typeof value==='string'&&(items as readonly string[]).includes(value);
function validQuery(q:HistoricalQuery):boolean{
 return symbolPattern.test(q.symbol)&&member(q.kind,kinds)&&member(q.session,sessions)&&member(q.feed,feeds)&&validDay(q.date);
}
export function parseHistoricalQuery(params:URLSearchParams):HistoricalQuery|null{
 if([...params].length!==queryKeys.length||queryKeys.some(k=>params.getAll(k).length!==1))return null;
 const q=Object.fromEntries(params) as HistoricalQuery;
 return validQuery(q)?q:null;
}
function nyInstant(day:string,minutes:number):number{
 // Noon UTC is unambiguous in NY on all DST transition dates. Offsets
 // never change during the selected trading-day windows (04:00–20:00).
 const noon=Date.parse(day+'T12:00:00Z');
 const local=Object.fromEntries(ny.formatToParts(new Date(noon)).map(p=>[p.type,p.value]));
 const offset=Date.UTC(Number(local.year),Number(local.month)-1,Number(local.day),Number(local.hour),Number(local.minute))-noon;
 return Date.parse(day+'T00:00:00Z')+minutes*MINUTE-offset;
}
export function buildHistoricalWindow(q:HistoricalQuery,now=new Date()):HistoricalWindow|null{
 if(!validQuery(q)||!Number.isFinite(now.valueOf()))return null;
 const today=marketSessionDate(now);
 if(!today||q.date>today||Date.parse(today)-Date.parse(q.date)>30*DAY)return null;
 // Use the repository's verified 2026–2028 exchange calendar, including early closes.
 if(!marketSessionOpen(new Date(nyInstant(q.date,600))))return null;
 const close=marketSessionOpen(new Date(nyInstant(q.date,780)))?960:780;
 const [startMinute,endMinute]=q.session==='regular'?[570,close]:q.session==='pre-market'?[240,570]:[close,close===780?1020:1200];
 const start=nyInstant(q.date,startMinute),sessionEnd=nyInstant(q.date,endMinute);
 const end=Math.min(sessionEnd,Math.floor((now.valueOf()-LAG)/INTERVAL)*INTERVAL);
 if(end-start<INTERVAL)return null;
 return {start:new Date(start).toISOString(),endExclusive:new Date(end).toISOString(),completeSession:end===sessionEnd};
}
function result(q:HistoricalQuery,window:HistoricalWindow|null,status:HistoricalResearchResult['status'],reason:string,now?:Date,rows:HistoricalRow[]=[],hasMore=false):HistoricalResearchResult{
 return {...q,source:'Alpaca Market Data API',currency:'USD',adjustmentMethod:'raw',window,status,reason,retrievedAt:now&&Number.isFinite(now.valueOf())?now.toISOString():null,rows,hasMore};
}
function observedTime(value:unknown,window:HistoricalWindow,now:Date):value is string{
 if(typeof value!=='string'||!utcStamp.test(value))return false;
 const time=Date.parse(value);
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,19)===value.slice(0,19)&&time>=Date.parse(window.start)&&time<Date.parse(window.endExclusive)&&time<=now.valueOf()-LAG;
}
function stampKey(stamp:string){return stamp.slice(0,19)+'.'+(stamp.includes('.')?stamp.slice(20,-1):'').padEnd(9,'0')+'Z';}
function normalizeRow(raw:unknown,q:HistoricalQuery,window:HistoricalWindow,now:Date):HistoricalRow|null{
 const r=record(raw);
 if(!r||(r.symbol!==undefined&&r.symbol!==q.symbol)||!observedTime(r.t,window,now))return null;
 const asOf=r.t;
 if(q.kind==='bars'){
  const t=Date.parse(asOf);
  if(t%INTERVAL!==0||stampKey(asOf).slice(19)!=='.000000000Z'||t+INTERVAL>Date.parse(window.endExclusive)||!positive(r.o)||!positive(r.h)||!positive(r.l)||!positive(r.c)||r.h<Math.max(r.o,r.l,r.c)||r.l>Math.min(r.o,r.h,r.c))return null;
  return {kind:'bars',asOf,open:r.o,high:r.h,low:r.l,close:r.c,volume:count(r.v),vwap:positive(r.vw)?r.vw:null,tradeCount:count(r.n)};
 }
 if(q.kind==='trades'){
  if(!positive(r.p)||!positive(r.s))return null;
  const conditions=Array.isArray(r.c)&&r.c.length<=20&&r.c.every(v=>typeof v==='string'&&/^[A-Za-z0-9@!+* ._-]{1,4}$/.test(v))?[...r.c] as string[]:null;
  const tradeId=typeof r.i==='number'&&Number.isSafeInteger(r.i)&&r.i>=0?String(r.i):typeof r.i==='string'&&/^\d{1,30}$/.test(r.i)?r.i:null;
  return {kind:'trades',asOf,price:r.p,size:r.s,exchange:code(r.x),conditions,tradeId,tape:code(r.z)};
 }
 // Quote price/size of zero can represent a missing side. A crossed pair is
 // preserved but not interpreted as a negative spread or consolidated NBBO.
 const bid=positive(r.bp)?r.bp:null,ask=positive(r.ap)?r.ap:null;
 if(bid===null&&ask===null)return null;
 return {kind:'quotes',asOf,bid,ask,bidSize:bid===null?null:count(r.bs),askSize:ask===null?null:count(r.as),bidExchange:bid===null?null:code(r.bx),askExchange:ask===null?null:code(r.ax),spread:bid!==null&&ask!==null&&ask>=bid?ask-bid:null};
}
export function normalizeHistoricalResearch(raw:unknown,q:HistoricalQuery,window:HistoricalWindow,now:Date):HistoricalResearchResult{
 const bad=()=>result(q,window,'unavailable','The provider response could not be verified.',now);
 const expected=buildHistoricalWindow(q,now);
 if(!expected||window.start!==expected.start||Date.parse(window.endExclusive)>Date.parse(expected.endExclusive)||Date.parse(window.endExclusive)<=Date.parse(window.start))return bad();
 const root=record(raw),rowSet=root?.[q.kind];
 if(!root||root.symbol!==q.symbol||(root.currency!==undefined&&root.currency!=='USD')||(root.feed!==undefined&&root.feed!==q.feed)||!Array.isArray(rowSet)||rowSet.length>LIMIT||!Object.hasOwn(root,'next_page_token')||(root.next_page_token!==null&&(typeof root.next_page_token!=='string'||!root.next_page_token||root.next_page_token.length>2048)))return bad();
 let partial=!window.completeSession||Boolean(root.next_page_token);
 const rows:HistoricalRow[]=[];
 const exact=new Set<string>(),bars=new Map<string,string>(),conflicts=new Set<string>(),trades=new Map<string,string>(),tradeConflicts=new Set<string>();
 const tradeKey=(r:HistoricalTrade)=>r.exchange!==null&&r.tradeId!==null?r.exchange+'|'+r.tradeId:null;
 for(const item of rowSet){
  const row=normalizeRow(item,q,window,now);
  if(!row){partial=true;continue;}
  const signature=JSON.stringify({...row,asOf:stampKey(row.asOf)});
  // Do not collapse indistinguishable individual observations: an exact timestamp,
  // price and size need not uniquely identify an executed trade or quote.
  if(row.kind==='bars'&&exact.has(signature))continue;
  if(row.kind==='bars')exact.add(signature);
  if(row.kind==='trades'){const k=tradeKey(row);if(k){const prior=trades.get(k);if(prior){if(prior!==signature){tradeConflicts.add(k);partial=true;}continue;}trades.set(k,signature);}}
  if(row.kind==='bars'){
   const key=stampKey(row.asOf),prior=bars.get(key);
   if(prior&&prior!==signature){conflicts.add(key);partial=true;continue;}
   bars.set(key,signature);
   if(row.volume===null||row.vwap===null||row.tradeCount===null)partial=true;
  }
  rows.push(row);
 }
 const verified=rows.filter(r=>r.kind==='bars'?!conflicts.has(stampKey(r.asOf)):r.kind==='trades'?!tradeConflicts.has(tradeKey(r)??''):true).sort((a,b)=>q.kind==='bars'?stampKey(a.asOf).localeCompare(stampKey(b.asOf)):stampKey(b.asOf).localeCompare(stampKey(a.asOf)));
 // Missing bar intervals are not interpreted as zero volume. Mark the time-series incomplete.
 if(q.kind==='bars'&&verified.length<(Date.parse(window.endExclusive)-Date.parse(window.start))/INTERVAL)partial=true;
 const hasMore=Boolean(root.next_page_token);
 const reason=hasMore?'Provider returned one bounded page; additional observations exist. No pagination request was sent.'
  :!verified.length?'No validated observations in this window. This does not establish zero trading or liquidity.'
  :partial?'Only part of the selected window or provider observations could be verified. Gaps are not zero activity.'
  :q.kind==='bars'?'Validated reported five-minute bars for the selected historical window.':'Validated individual observations for the selected historical window. Bounded sample, not a live or complete market tape.';
 return result(q,window,partial?'partial':verified.length?'ok':'empty',reason,now,verified,hasMore);
}
export function alpacaHistoricalResearchEnabled(env:Env=process.env):boolean{
 return env.RADAR_PRIVATE_SITE_ENABLED==='true'&&env.ALPACA_HISTORY_ENABLED==='true'&&env.ALPACA_RESEARCH_HISTORY_ENABLED==='true'&&Boolean(env.ALPACA_API_KEY?.trim()&&env.ALPACA_API_SECRET?.trim());
}
async function boundedJson(res:Response):Promise<unknown>{
 if(!res.body||!res.headers.get('content-type')?.includes('application/json')||Number(res.headers.get('content-length'))>MAX_BYTES)throw Error('Invalid payload');
 const reader=res.body.getReader(),decoder=new TextDecoder();let size=0,value='';
 try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>MAX_BYTES){await reader.cancel();throw Error('Response too large');}value+=decoder.decode(next.value,{stream:true});}return JSON.parse(value+decoder.decode());}
 finally{reader.releaseLock();}
}
export async function fetchAlpacaHistoricalResearch(q:HistoricalQuery,{env=process.env,fetcher=fetch,now=new Date(),clock=()=>new Date()}:FetchDeps={}):Promise<HistoricalResearchResult>{
 if(!alpacaHistoricalResearchEnabled(env))return result(q,null,'disabled','Private historical market research is not enabled.');
 const window=buildHistoricalWindow(q,now);
 if(!window)return result(q,null,'unavailable','Choose a trading date within the past 30 days and a session with completed historical intervals.');
 try{
  const url=new URL(`https://data.alpaca.markets/v2/stocks/${encodeURIComponent(q.symbol)}/${q.kind}`);
  // Alpaca end is inclusive; use one nanosecond before exclusive cutoff.
  const end=new Date(Date.parse(window.endExclusive)-1).toISOString().replace('Z','999999Z');
  for(const [key,value] of Object.entries({feed:q.feed,start:window.start,end,limit:String(LIMIT),currency:'USD',asof:'-',sort:q.kind==='bars'?'asc':'desc',...(q.kind==='bars'?{timeframe:'5Min',adjustment:'raw'}:{})}))url.searchParams.set(key,value);
  const response=await fetchWithoutRedirect(url,{headers:{'APCA-API-KEY-ID':env.ALPACA_API_KEY!,'APCA-API-SECRET-KEY':env.ALPACA_API_SECRET!,Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(8000)},fetcher);
  if(!response.ok)return result(q,window,'unavailable',[401,403].includes(response.status)?'The provider did not verify credentials or historical feed entitlement. No fallback or subscription upgrade.':response.status===429?'The provider rate limit was reached. No retry was sent.':'Historical market data is unavailable. No retry was sent.');
  const raw=await boundedJson(response);
  return normalizeHistoricalResearch(raw,q,window,clock());
 }catch{return result(q,window,'unavailable','The historical market-data response could not be verified. No retry was sent.');}
}
/** Small memory-only cache. The free endpoint is manually triggered by the
 * authenticated owner, and no provider history is retained durably. */
export function createHistoricalResearchLoader({env=process.env,fetcher=fetch,clock=()=>new Date()}:Omit<FetchDeps,'now'>={}){
 const cache=new Map<string,{expires:number;value:HistoricalResearchResult}>();
 const pending=new Map<string,Promise<HistoricalResearchResult>>();let nextRequestAt=0,identity:string|null=null;
 return async function load(q:HistoricalQuery):Promise<HistoricalResearchResult>{
  const now=clock();
  if(!alpacaHistoricalResearchEnabled(env)){cache.clear();identity=null;return result(q,null,'disabled','Private historical market research is not enabled.');}
  const currentIdentity=createHash('sha256').update((env.ALPACA_API_KEY??'')+'\0'+(env.ALPACA_API_SECRET??'')).digest('hex');
  if(identity!==currentIdentity){cache.clear();identity=currentIdentity;}
  const window=buildHistoricalWindow(q,now);
  if(!window)return result(q,null,'unavailable','No historical intervals for this date and session.');
  const key=[currentIdentity,q.symbol,q.kind,q.feed,q.session,q.date,window.endExclusive].join('|');
  const cached=cache.get(key);
  if(cached&&cached.expires>now.valueOf())return cached.value;
  const ongoing=pending.get(key);if(ongoing)return ongoing;
  if(pending.size>=1||now.valueOf()<nextRequestAt)return result(q,window,'unavailable','Historical research is cooling down. No provider request was sent.');
  nextRequestAt=now.valueOf()+5000;
  const request=fetchAlpacaHistoricalResearch(q,{env,fetcher,now,clock});pending.set(key,request);
  try{
   const value=await request;
   if(!alpacaHistoricalResearchEnabled(env)||identity!==currentIdentity)return result(q,null,'disabled','Private historical market research configuration changed.');
   if(cache.size>=30)cache.delete(cache.keys().next().value!);
   cache.set(key,{value,expires:clock().valueOf()+5*MINUTE});
   if(value.status==='unavailable')nextRequestAt=clock().valueOf()+MINUTE;
   return value;
  }finally{pending.delete(key);}
 };
}
export const getAlpacaHistoricalResearch=createHistoricalResearchLoader();
