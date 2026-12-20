import type {SnapshotBucket} from "./store";
import type {Env} from "./snapshot";
import {listedOrder,readEwom} from "./ewom";
import {readSince} from "./ewom-since";
import {dailyBars} from "./momentum";
import {chooseIndustryHoldings,rollTrack,startTrack,trackTotals,withMonthToDate,type IndustrySelection,type TrackFile} from "../../src/lib/market/ranked-track";

/** Live track record of the Ranked list (see src/lib/market/ranked-track.ts). Runs after the since-rank job:
 * starts at the current ranking, closes a period when a new ranking appears, and updates the month to date
 * once per completed session. A few Alpaca requests per change; nothing when nothing changed. */
const key="ewom/track-v1.json",maxSize=4*1024*1024,day=86400000;
const shift=(iso:string,days:number)=>new Date(Date.parse(iso+"T00:00:00Z")+days*day).toISOString().slice(0,10);

async function readJson<T>(bucket:SnapshotBucket,k:string):Promise<{value:T;etag:string}|null>{
 const head=await bucket.head(k);if(!head||head.size<1||head.size>maxSize)return null;
 const body=await bucket.get(k,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 return body?.arrayBuffer?{value:JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as T,etag:head.etag}:null;
}
export async function readTrack(bucket:SnapshotBucket){const r=await readJson<TrackFile>(bucket,key).catch(()=>null);return r?.value??null;}

/** Close on or before a day, and the average traded value over the 20 sessions up to it. */
async function pricesAt(env:Env,symbols:string[],asof:string,fetcher:typeof fetch){
 const closes:Record<string,number|null>={},exact:Record<string,number|null>={},dollars:Record<string,number|null>={};
 await dailyBars(env,symbols,shift(asof,-45),asof,fetcher,bars=>{for(const [s,rows] of bars){
  const upTo=rows.filter(b=>b.t.slice(0,10)<=asof);const last=upTo.at(-1);closes[s]=last?.c??null;exact[s]=last?.t.slice(0,10)===asof?last.c:null;
  const recent=upTo.slice(-20);dollars[s]=recent.length?recent.reduce((a,b)=>a+b.c*b.v,0)/recent.length:null;}});
 return {closes,exact,dollars};
}
async function latestClose(env:Env,symbol:string,from:string,to:string,fetcher:typeof fetch,strict:boolean){
 let c:number|null=null;await dailyBars(env,[symbol],from,to,fetcher,bars=>{
  const rows=bars.get(symbol),last=rows?.at(-1);
  if(last&&(!strict||last.t.slice(0,10)===to))c=last.c;
 });return c;
}

export async function refreshTrack(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch){
 if(!env.ALPACA_API_KEY||!env.ALPACA_API_SECRET)return null;
 const ewom=await readEwom(bucket);if(!ewom)return null;
 const {order:all,listed}=listedOrder(ewom),order=all.filter(s=>listed.has(s));
 const selection:IndustrySelection|undefined=Array.isArray(ewom.selectedTop)?{
  selectedTop:ewom.selectedTop,industryKeys:Object.fromEntries(order.map(s=>[s,ewom.rows[s].industryKey]))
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
  const {closes,exact,dollars}=await pricesAt(env,symbols,ewom.asof,fetcher);
  const terminal=track.industryPolicyFrom?exact:closes;
  if(!track.industryPolicyFrom&&!terminal.SPY)return null;
  track=rollTrack(track,ewom.asof,order,terminal,terminal.SPY??null,dollars,stamp,selection,{closes:exact,spy:exact.SPY??null});changed=true;
 }
 // Month to date, once per completed session, from the since-rank prices.
 const since=await readSince(bucket);
 if(since&&since.asof===track.current.asof&&since.priceSession&&since.priceSession>track.current.asof&&track.current.mtd.asOf!==since.priceSession){
  const strict=!!track.industryPolicyFrom;
  const latest=Object.fromEntries(track.current.holdings.map(h=>{
   const mark=since.bySymbol[h.symbol];
   return [h.symbol,mark&&(!strict||mark.lastDay===since.priceSession)?mark.last:null];
  }));
  const spy=await latestClose(env,"SPY",track.current.asof,since.priceSession,fetcher,strict);
  track=withMonthToDate(track,latest,spy,since.priceSession);changed=true;
 }
 if(changed){
  track.updatedAt=stamp;
  const bytes=new TextEncoder().encode(JSON.stringify(track));
  await bucket.put(key,bytes,{customMetadata:{updatedAt:stamp},onlyIf:stored?{etagMatches:stored.etag}:{etagDoesNotMatch:"*"}});
 }
 return {asof:track.current.asof,periods:track.periods.length,mtd:track.current.mtd.asOf,totals:trackTotals(track)};
}
