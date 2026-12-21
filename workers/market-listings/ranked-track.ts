import type {SnapshotBucket} from "./store";
import type {Env} from "./snapshot";
import {listedOrder,readEwom,readPublication} from "./ewom";
import {addBasket,evaluate,type PublishedRecord} from "../../src/lib/market/published-record";
import {lastCompletedSipSession} from "../../src/lib/studio/market-session";
import {readSince} from "./ewom-since";
import {dailyBars} from "./momentum";
import {chooseIndustryHoldings,rollTrack,startTrack,trackTotals,withMonthToDate,type IndustrySelection,type TrackFile} from "../../src/lib/market/ranked-track";

/** Live track record of the Ranked list (see src/lib/market/ranked-track.ts). Runs after the since-rank job:
 * starts at the current ranking, closes a period when a new ranking appears, and updates the month to date
 * once per completed session. A few Alpaca requests per change; nothing when nothing changed. */
const publishedKey="ewom/published-track-v1.json";
const key="ewom/track-v1.json",maxSize=4*1024*1024,day=86400000;
const shift=(iso:string,days:number)=>new Date(Date.parse(iso+"T00:00:00Z")+days*day).toISOString().slice(0,10);

async function readJson<T>(bucket:SnapshotBucket,k:string):Promise<{value:T;etag:string}|null>{
 const head=await bucket.head(k);if(!head||head.size<1||head.size>maxSize)return null;
 const body=await bucket.get(k,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 return body?.arrayBuffer?{value:JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as T,etag:head.etag}:null;
}
export async function readTrack(bucket:SnapshotBucket){const r=await readJson<TrackFile>(bucket,key).catch(()=>null);return r?.value??null;}

/** Close on or before a day, and the average traded value over the 20 sessions up to it. */
async function pricesAt(env:Env,symbols:string[],asof:string,fetcher:typeof fetch,baseDay?:string){
 const closes:Record<string,number|null>={},exact:Record<string,number|null>={},starts:Record<string,number|null>={},dollars:Record<string,number|null>={};
 const liquidityFrom=shift(asof,-45),from=baseDay&&baseDay<liquidityFrom?baseDay:liquidityFrom;
 // Request both dates for each symbol together: Alpaca can revise older closes after a split.
 await dailyBars(env,symbols,from,asof,fetcher,bars=>{for(const [s,rows] of bars){
  if(baseDay)starts[s]=rows.find(b=>b.t.slice(0,10)===baseDay)?.c??null;
  const upTo=rows.filter(b=>b.t.slice(0,10)<=asof);const last=upTo.at(-1);closes[s]=last?.c??null;exact[s]=last?.t.slice(0,10)===asof?last.c:null;
  const recent=upTo.slice(-20);dollars[s]=recent.length?recent.reduce((a,b)=>a+b.c*b.v,0)/recent.length:null;}});
 return {closes,exact,starts,dollars};
}
async function spyPair(env:Env,from:string,to:string,fetcher:typeof fetch,strict:boolean){
 let base:number|null=null,last:number|null=null;
 await dailyBars(env,["SPY"],from,to,fetcher,bars=>{
  const rows=bars.get("SPY");
  if(strict){
   base=rows?.find(b=>b.t.slice(0,10)===from)?.c??null;
   last=rows?.find(b=>b.t.slice(0,10)===to)?.c??null;
  }else last=rows?.at(-1)?.c??null;
 });return {base,last};
}

export async function refreshTrack(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch){
 if(!env.ALPACA_API_KEY||!env.ALPACA_API_SECRET)return null;
 const ewom=await readEwom(bucket);if(!ewom)return null;
 const {order:all,listed}=listedOrder(ewom),order=all.filter(s=>listed.has(s));
 const selection:IndustrySelection|undefined=Array.isArray(ewom.selectedTop)?{
  selectedTop:ewom.selectedTop,industryKeys:Object.fromEntries(order.map(s=>[s,ewom.rows[s].industryKey])),
  source:{asof:ewom.asof,generatedAt:ewom.generatedAt||null,code:ewom.code??null,publishedAt:(await readPublication(bucket,ewom))?.publishedAt??null}
 }:undefined;
 const stored=await readJson<TrackFile>(bucket,key).catch(()=>null);
 let track=stored?.value??null,changed=false;const stamp=now.toISOString();
 if(!track){
  if(!selection)return null; // Legacy browse files do not carry verified selection metadata.
  const top=chooseIndustryHoldings(order,[],selection),{exact:closes,dollars}=await pricesAt(env,[...top,"SPY"],ewom.asof,fetcher);
  if(top.filter(s=>closes[s]).length<top.length*0.9||!closes.SPY)return null; // wait for prices
  track=startTrack(ewom.asof,order,closes,closes.SPY,dollars,stamp,selection);changed=true;
 }else if(selection&&ewom.asof>track.current.asof){
  const prev=track.current.holdings.map(h=>h.symbol);
  const next=chooseIndustryHoldings(order,prev,selection);
  const symbols=[...new Set([...prev,...next,"SPY"])];
  const strict=!!track.industryPolicyFrom;
  const {closes,exact,starts,dollars}=await pricesAt(env,symbols,ewom.asof,fetcher,strict?track.current.asof:undefined);
  const terminal=strict?exact:closes;
  if(!strict&&!terminal.SPY)return null;
  track=rollTrack(track,ewom.asof,order,terminal,terminal.SPY??null,dollars,stamp,selection,
   {closes:exact,spy:exact.SPY??null},strict?{closes:starts,spy:starts.SPY??null}:undefined);changed=true;
 }
 // Month to date, once per completed session, from the since-rank prices.
 const since=await readSince(bucket);
 if(since&&since.asof===track.current.asof&&since.priceSession&&since.priceSession>track.current.asof&&track.current.mtd.asOf!==since.priceSession){
  const strict=!!track.industryPolicyFrom;
  const latest:Record<string,number|null>={},starts:Record<string,number|null>={};
  for(const {symbol} of track.current.holdings){
   const mark=since.bySymbol[symbol];
   latest[symbol]=mark&&(!strict||mark.lastDay===since.priceSession)?mark.last:null;
   if(strict)starts[symbol]=mark?.baseDay===track.current.asof?mark.base:null;
  }
  const spy=await spyPair(env,track.current.asof,since.priceSession,fetcher,strict);
  track=withMonthToDate(track,latest,spy.last,since.priceSession,strict?{closes:starts,spy:spy.base}:undefined);changed=true;
 }
 if(changed){
  track.updatedAt=stamp;
  const bytes=new TextEncoder().encode(JSON.stringify(track));
  await bucket.put(key,bytes,{customMetadata:{updatedAt:stamp},onlyIf:stored?{etagMatches:stored.etag}:{etagDoesNotMatch:"*"}});
 }
 return {asof:track.current.asof,periods:track.periods.length,mtd:track.current.mtd.asOf,totals:trackTotals(track)};
}

export async function readPublishedRecord(bucket:SnapshotBucket){return (await readJson<PublishedRecord>(bucket,publishedKey).catch(()=>null))?.value??null;}

/** The publication-aware record (published-record.ts). Separate object; the legacy practice basket is untouched. */
export async function refreshPublishedRecord(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch){
 if(!env.ALPACA_API_KEY||!env.ALPACA_API_SECRET)return null;
 const stored=await readJson<PublishedRecord>(bucket,publishedKey);
 let record=stored?.value??null;
 const ewom=await readEwom(bucket),publication=ewom&&await readPublication(bucket,ewom);
 if(ewom&&publication&&Array.isArray(ewom.selectedTop)){
  const {order:all,listed}=listedOrder(ewom),order=all.filter(s=>listed.has(s));
  const selection={selectedTop:ewom.selectedTop,industryKeys:Object.fromEntries(order.map(s=>[s,ewom.rows[s].industryKey]))};
  const previous=record?.baskets.at(-1);
  if(!previous||publication.asof>previous.publication.asof){
   const symbols=[...new Set([...previous?.holdings??[],...chooseIndustryHoldings(order,previous?.holdings??[],selection)])];
   const {dollars}=await pricesAt(env,symbols,ewom.asof,fetcher);
   record=addBasket(record,publication,order,selection,dollars);
  }
 }
 const session=lastCompletedSipSession(now);
 if(!record||!session)return null;
 if(record.mark?.status!=="ok"||record.mark.asOf!==session||record.baskets.length!==stored?.value.baskets.length){
  record=await evaluate(record,session,async(basket,to,toOpen)=>{
   const open:Record<string,number>={},close:Record<string,number>={};
   await dailyBars(env,[...basket.holdings,"SPY"],basket.entry,to,fetcher,bars=>{for(const [s,rows] of bars){
    const first=rows.find(b=>b.t.slice(0,10)===basket.entry),last=rows.find(b=>b.t.slice(0,10)===to);
    if(first)open[s]=first.o;if(last)close[s]=toOpen?last.o:last.c;}});
   return {open,close};
  });
 }
 const {updatedAt:_a,...next}=record,{updatedAt:_b,...saved}=stored?.value??{};void _a;void _b;
 if(JSON.stringify(next)!==JSON.stringify(saved))await bucket.put(publishedKey,new TextEncoder().encode(JSON.stringify({...record,updatedAt:now.toISOString()})),{customMetadata:{updatedAt:now.toISOString()},onlyIf:stored?{etagMatches:stored.etag}:{etagDoesNotMatch:"*"}});
 return {baskets:record.baskets.length,mark:record.mark};
}
