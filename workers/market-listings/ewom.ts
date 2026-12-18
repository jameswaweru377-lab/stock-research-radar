import type {SnapshotBucket} from "./store";
import {readHead,readRegularCatalog} from "./store";
import type {SinceFile,SinceRow} from "../../src/lib/market/ewom-since";
import {readSince} from "./ewom-since";

/** Monthly EWOM quality rank (published by the ewom-monthly workflow). Parsed once per object version. */
const key="ewom/latest.json";
let cached:{etag:string;data:EwomFile}|null=null;
export type EwomRaw={pe:number|null;revenue_growth:number|null;trend_12_1:number|null;op_margin_on_assets:number|null};
export type EwomRow={score:number|null;focused?:number|null;industry:string;signals:Record<string,number>;raw?:EwomRaw};
export type EwomFile={version:1|2;eligible?:number;unranked?:Record<string,string>;asof:string;month:string;generatedAt:string;stocks:number;tier:string;test:Record<string,unknown>;signalLabels:Record<string,string>;forward:Record<string,unknown>;previousTop?:{month:string;asof:string;symbols:string[]}|null;rows:Record<string,EwomRow>};

export async function readEwom(bucket:SnapshotBucket):Promise<EwomFile|null>{
 const head=await bucket.head(key);if(!head||head.size<2||head.size>16*1024*1024)return null;
 if(cached?.etag===head.etag)return cached.data;
 const body=await bucket.get(key,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 if(!body?.arrayBuffer)return null;
 const data=JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as EwomFile;
 if((data?.version!==1&&data?.version!==2)||typeof data.rows!=="object")return null;
 cached={etag:head.etag,data};return data;
}

/** One stock's rank plus the shared context (no other stocks' rows). */
export function ewomFor(file:EwomFile,symbol:string,since:SinceFile|null=null){
 const {rows,unranked,...meta}=file;
 const s=since&&since.asof===file.asof&&Object.hasOwn(since.bySymbol,symbol)?since.bySymbol[symbol]:null;
 return {...meta,row:Object.hasOwn(rows,symbol)?rows[symbol]:null,reason:unranked&&Object.hasOwn(unranked,symbol)?unranked[symbol]:null,since:s,sinceUpdatedAt:since?.asof===file.asof?since.updatedAt:null};
}

export type EwomListRow={symbol:string;name:string;score:number;industry:string;price:number|null;change:number|null;signals:Record<string,number>;raw:EwomRaw|null;since:SinceRow|null};
/** Every ranked stock, best first, joined with the last completed session's name, close and change. */
export function ewomList(file:EwomFile,catalog:{session:string;rows:{symbol:string;name:string;session?:{close:number;change:number|null}}[]}|null,since:SinceFile|null=null){
 const sinceRows=since&&since.asof===file.asof?since.bySymbol:{};
 const listing=new Map((catalog?.rows??[]).map(r=>[r.symbol,r]));
 const rows:EwomListRow[]=[];
 for(const [symbol,r] of Object.entries(file.rows)){
  if(r.score==null)continue;
  const l=listing.get(symbol);
  rows.push({symbol,name:l?.name??symbol,score:r.score,industry:r.industry,price:l?.session?.close??null,change:l?.session?.change??null,signals:r.signals,raw:r.raw??null,since:Object.hasOwn(sinceRows,symbol)?sinceRows[symbol]:null});
 }
 rows.sort((a,b)=>b.score-a.score||a.symbol.localeCompare(b.symbol));
 const {rows:_ignored,unranked:_unranked,...meta}=file;void _ignored;void _unranked;
 return {...meta,session:catalog?.session??null,sinceUpdatedAt:since&&since.asof===file.asof?since.updatedAt:null,rows};
}

let listCache:{at:number;etag:string;since:string|null;data:ReturnType<typeof ewomList>}|null=null;
const listKey="ewom/list-v1.json";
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
 if(listCache&&listCache.etag===etag&&listCache.since===(since?.updatedAt??null)&&now-listCache.at<15*60000)return listCache.data;
 const stamp=[etag,since?.updatedAt??"",(await readHead(bucket).catch(()=>null))?.etag??""].join("|");
 const data=await listFromStore(bucket,listKey,stamp,async()=>ewomList(file,await readRegularCatalog(bucket).catch(()=>null),since),d=>!!d.session);
 listCache={at:now,etag,since:since?.updatedAt??null,data};return data;
}
