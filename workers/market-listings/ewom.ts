import type {SnapshotBucket} from "./store";
import {readHead,readRegularCatalog} from "./store";
import type {SinceFile,SinceRow} from "../../src/lib/market/ewom-since";
import {readSince} from "./ewom-since";
import type {Publication} from "../../src/lib/market/published-record";

/** Monthly EWOM quality rank (published by the ewom-monthly workflow). Parsed once per object version. */
const key="ewom/latest.json";
let cached:{etag:string;data:EwomFile}|null=null;
export type EwomRaw={pe:number|null;revenue_growth:number|null;trend_12_1:number|null;op_margin_on_assets:number|null};
export type EwomRow={score:number|null;focused?:number|null;industry:string;industryKey?:string|null;cohorts?:Record<string,{scope:"market"|"industry";n:number;fallback:boolean}>;signals:Record<string,number>;raw?:EwomRaw;cap?:number|null;below_average?:boolean;avg9_ratio?:number|null};
export type EwomFile={version:1|2;eligible?:number;unranked?:Record<string,string>;asof:string;month:string;shareBasis?:string;generatedAt:string;code?:string|null;/** Checksum of the published bytes; set on read. */ sha256?:string;stocks:number;tier:string;test:Record<string,unknown>;signalLabels:Record<string,string>;forward:Record<string,unknown>;previousTop?:{month:string;asof:string;symbols:string[]}|null;
 /** v3 (docs/RANKED_V3_PREREGISTRATION.md): listed companies best first, $2B+ and at most 3 per industry in the top 20. */
 order?:string[]|null;scoreOrder?:string[];selectedTop?:string[];rules?:{min_cap:number;per_industry:number;average_months?:number}|null;rows:Record<string,EwomRow>};

/** The list's order: the published v3 order when the file has one, then every other ranked stock by score
 * (not listed: too small). Without a published order, every ranked stock by score, all listed. */
export function listedOrder(file:EwomFile){
 const ranked=Object.keys(file.rows).filter(s=>file.rows[s].score!=null);
 const sortDisplay=(a:string,b:string)=>(file.rows[b].score??0)-(file.rows[a].score??0)||a.localeCompare(b);
 const scoreOrder=Array.isArray(file.scoreOrder)?new Set(file.scoreOrder.filter(s=>Object.hasOwn(file.rows,s)&&file.rows[s].score!=null)):new Set<string>();
 const byScore=[...scoreOrder,...ranked.filter(s=>!scoreOrder.has(s)).sort(sortDisplay)];
 if(!Array.isArray(file.order)||(!file.order.length&&!Array.isArray(file.selectedTop)))return {order:byScore,listed:new Set(byScore)};
 const listed=new Set(file.order.filter(s=>Object.hasOwn(file.rows,s)&&file.rows[s].score!=null));
 return {order:[...[...listed],...byScore.filter(s=>!listed.has(s))],listed};
}

export async function readEwom(bucket:SnapshotBucket):Promise<EwomFile|null>{
 const head=await bucket.head(key);if(!head||head.size<2||head.size>16*1024*1024)return null;
 if(cached?.etag===head.etag)return cached.data;
 const body=await bucket.get(key,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 if(!body?.arrayBuffer)return null;
 const bytes=await body.arrayBuffer(),data=JSON.parse(new TextDecoder().decode(bytes)) as EwomFile;
 if((data?.version!==1&&data?.version!==2)||typeof data.rows!=="object")return null;
 data.sha256=[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(b=>b.toString(16).padStart(2,"0")).join("");
 cached={etag:head.etag,data};return data;
}

/** The receipt the publisher wrote for exactly these bytes. No receipt means publication is not verified. */
export async function readPublication(bucket:SnapshotBucket,file:EwomFile):Promise<Publication|null>{
 if(!file.sha256)return null;
 const k="ewom/published/"+file.sha256+".json",head=await bucket.head(k).catch(()=>null);
 if(!head||head.size<2||head.size>4096)return null;
 const body=await bucket.get(k,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}}).catch(()=>null);
 if(!body?.arrayBuffer)return null;
 const r=JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as Partial<Publication>;
 return r.sha256===file.sha256&&Number.isFinite(Date.parse(r.publishedAt??""))?{sha256:file.sha256,asof:file.asof,publishedAt:r.publishedAt!,generatedAt:file.generatedAt||null}:null;
}

/** One stock's rank plus the shared context (no other stocks' rows). */
export function ewomFor(file:EwomFile,symbol:string,since:SinceFile|null=null){
 const {rows,unranked,scoreOrder:_scoreOrder,selectedTop:_selectedTop,...meta}=file;void _scoreOrder;void _selectedTop;
 const s=since&&since.asof===file.asof&&Object.hasOwn(since.bySymbol,symbol)?since.bySymbol[symbol]:null;
 return {...meta,row:Object.hasOwn(rows,symbol)?rows[symbol]:null,reason:unranked&&Object.hasOwn(unranked,symbol)?unranked[symbol]:null,since:s,sinceUpdatedAt:since?.asof===file.asof?since.updatedAt:null};
}

export type EwomListRow={symbol:string;name:string;score:number;industry:string;price:number|null;change:number|null;cohorts?:Record<string,{scope:"market"|"industry";n:number;fallback:boolean}>;signals:Record<string,number>;raw:EwomRaw|null;since:SinceRow|null;listed:boolean;cap:number|null;belowAverage:boolean;belowAverageNow:boolean};
/** Live warning (not the rank): is the latest close under the 10-month average that includes it? The ranking file
 * gives the mean of the last nine month-end closes as a ratio to the ranking-day close; the nightly price check
 * gives the latest close against that day. Without a newer close, the month-end answer stands. */
export function belowAverageNow(r:EwomRow,since:SinceRow|null){
 const ratio=r.avg9_ratio,change=since?.change;
 if(typeof ratio==="number"&&ratio>0&&typeof change==="number"&&Number.isFinite(change))return 1+change<ratio;
 return r.below_average===true;
}
/** Every ranked stock in list order (listed companies first), joined with the last completed session's name, close and change. */
export function ewomList(file:EwomFile,catalog:{session:string;rows:{symbol:string;name:string;session?:{close:number;change:number|null}}[]}|null,since:SinceFile|null=null){
 const sinceRows=since&&since.asof===file.asof?since.bySymbol:{};
 const listing=new Map((catalog?.rows??[]).map(r=>[r.symbol,r]));
 const {order,listed}=listedOrder(file);
 const rows:EwomListRow[]=order.map(symbol=>{const r=file.rows[symbol],l=listing.get(symbol);
  const s=Object.hasOwn(sinceRows,symbol)?sinceRows[symbol]:null;
  return {symbol,name:l?.name??symbol,score:r.score as number,industry:r.industry,price:l?.session?.close??null,change:l?.session?.change??null,cohorts:r.cohorts,signals:r.signals,raw:r.raw??null,
   since:s,listed:listed.has(symbol),cap:typeof r.cap==="number"?r.cap:null,belowAverage:r.below_average===true,belowAverageNow:belowAverageNow(r,s)};});
 const {rows:_ignored,unranked:_unranked,order:_order,scoreOrder:_scoreOrder,...meta}=file;void _scoreOrder;void _ignored;void _unranked;void _order;
 return {...meta,session:catalog?.session??null,sinceUpdatedAt:since&&since.asof===file.asof?since.updatedAt:null,rows};
}

let listCache:{at:number;etag:string;since:string|null;publishedAt:string|null;data:ReturnType<typeof ewomList>}|null=null;
const listKey="ewom/list-v5.json";
/** Shared by every server copy: a finished result is saved in R2 under a stamp of its inputs, so a copy with an empty
 * memory reads it back instead of rebuilding it (the ranked list and the large-company screen each take about a second). */
export async function listFromStore<T>(bucket:SnapshotBucket,key:string,stamp:string,build:()=>Promise<T>,keep:(data:T)=>boolean):Promise<T>{
 const head=await bucket.head(key).catch(()=>null);
 if(head&&head.size>1&&head.size<=16*1024*1024&&head.customMetadata?.stamp===stamp){
  const body=await bucket.get(key,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}}).catch(()=>null);
  const saved=body?.arrayBuffer?await body.arrayBuffer().then(b=>JSON.parse(new TextDecoder().decode(b)) as T).catch(()=>null):null;
  if(saved)return saved;
 }
 const data=await build();
 // Only a result worth keeping is saved (a list without its catalog is not); losing a write race is harmless.
 if(keep(data))await bucket.put(key,new TextEncoder().encode(JSON.stringify(data)),{customMetadata:{stamp},onlyIf:head?{etagMatches:head.etag}:{etagDoesNotMatch:"*"}}).catch(()=>null);
 return data;
}
/** Cached for 15 minutes in memory per published file, and shared across server copies through R2. */
export async function readEwomList(bucket:SnapshotBucket,now=Date.now()){
 const file=await readEwom(bucket);if(!file)return null;
 const etag=cached?.etag??"";
 const since=await readSince(bucket);
 const publishedAt=(await readPublication(bucket,file))?.publishedAt??null;
 if(listCache&&listCache.etag===etag&&listCache.publishedAt===publishedAt&&listCache.since===(since?.updatedAt??null)&&now-listCache.at<15*60000)return listCache.data;
 const stamp=[etag,publishedAt??"",since?.updatedAt??"",(await readHead(bucket).catch(()=>null))?.etag??""].join("|");
 const data=await listFromStore(bucket,listKey,stamp,async()=>({...ewomList(file,await readRegularCatalog(bucket).catch(()=>null),since),publishedAt}),d=>!!d.session);
 listCache={at:now,etag,publishedAt,since:since?.updatedAt??null,data};return data;
}
