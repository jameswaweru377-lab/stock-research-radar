import type {SnapshotBucket} from "./store";
import type {Env} from "./snapshot";
import {readEwom} from "./ewom";
import {readSince} from "./ewom-since";
import {dailyBars} from "./momentum";
import {rollTrack,startTrack,trackTotals,withMonthToDate,TRACK_BUFFER,TRACK_TOP,type TrackFile} from "../../src/lib/market/ranked-track";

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
 const closes:Record<string,number|null>={},dollars:Record<string,number|null>={};
 await dailyBars(env,symbols,shift(asof,-45),asof,fetcher,bars=>{for(const [s,rows] of bars){
  const upTo=rows.filter(b=>b.t.slice(0,10)<=asof);const last=upTo.at(-1);closes[s]=last?.c??null;
  const recent=upTo.slice(-20);dollars[s]=recent.length?recent.reduce((a,b)=>a+b.c*b.v,0)/recent.length:null;}});
 return {closes,dollars};
}
async function latestClose(env:Env,symbol:string,from:string,to:string,fetcher:typeof fetch){
 let c:number|null=null;await dailyBars(env,[symbol],from,to,fetcher,bars=>{const rows=bars.get(symbol);if(rows?.length)c=rows[rows.length-1].c;});return c;
}

export async function refreshTrack(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch){
 if(!env.ALPACA_API_KEY||!env.ALPACA_API_SECRET)return null;
 const ewom=await readEwom(bucket);if(!ewom)return null;
 const order=Object.entries(ewom.rows).filter(([,r])=>r.score!=null).sort((a,b)=>(b[1].score??0)-(a[1].score??0)||a[0].localeCompare(b[0])).map(([s])=>s);
 if(order.length<TRACK_BUFFER)return null;
 const stored=await readJson<TrackFile>(bucket,key).catch(()=>null);
 let track=stored?.value??null,changed=false;const stamp=now.toISOString();
 if(!track){
  const top=order.slice(0,TRACK_TOP),{closes,dollars}=await pricesAt(env,[...top,"SPY"],ewom.asof,fetcher);
  if(top.filter(s=>closes[s]).length<TRACK_TOP*0.9||!closes.SPY)return null; // wait for prices
  track=startTrack(ewom.asof,order,closes,closes.SPY,dollars,stamp);changed=true;
 }else if(ewom.asof>track.current.asof){
  const symbols=[...new Set([...track.current.holdings.map(h=>h.symbol),...order.slice(0,TRACK_BUFFER),"SPY"])];
  const {closes,dollars}=await pricesAt(env,symbols,ewom.asof,fetcher);
  if(!closes.SPY)return null;
  track=rollTrack(track,ewom.asof,order,closes,closes.SPY,dollars,stamp);changed=true;
 }
 // Month to date, once per completed session, from the since-rank prices.
 const since=await readSince(bucket);
 if(since&&since.asof===track.current.asof&&since.priceSession&&since.priceSession>track.current.asof&&track.current.mtd.asOf!==since.priceSession){
  const latest=Object.fromEntries(track.current.holdings.map(h=>[h.symbol,since.bySymbol[h.symbol]?.last??null]));
  const spy=await latestClose(env,"SPY",track.current.asof,since.priceSession,fetcher);
  track=withMonthToDate(track,latest,spy,since.priceSession);changed=true;
 }
 if(changed){
  track.updatedAt=stamp;
  const bytes=new TextEncoder().encode(JSON.stringify(track));
  await bucket.put(key,bytes,{customMetadata:{updatedAt:stamp},onlyIf:stored?{etagMatches:stored.etag}:{etagDoesNotMatch:"*"}});
 }
 return {asof:track.current.asof,periods:track.periods.length,mtd:track.current.mtd.asOf,totals:trackTotals(track)};
}
