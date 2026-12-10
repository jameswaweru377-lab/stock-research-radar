import type {SnapshotBucket} from "./store";
import {readRegularCatalog} from "./store";

/** Monthly EWOM quality rank (published by the ewom-monthly workflow). Parsed once per object version. */
const key="ewom/latest.json";
let cached:{etag:string;data:EwomFile}|null=null;
export type EwomRaw={pe:number|null;revenue_growth:number|null;trend_12_1:number|null;op_margin_on_assets:number|null};
export type EwomRow={score:number|null;focused?:number|null;industry:string;signals:Record<string,number>;raw?:EwomRaw};
export type EwomFile={version:1|2;eligible?:number;unranked?:Record<string,string>;asof:string;month:string;generatedAt:string;stocks:number;tier:string;test:Record<string,unknown>;signalLabels:Record<string,string>;forward:Record<string,unknown>;rows:Record<string,EwomRow>};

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
export function ewomFor(file:EwomFile,symbol:string){
 const {rows,unranked,...meta}=file;
 return {...meta,row:Object.hasOwn(rows,symbol)?rows[symbol]:null,reason:unranked&&Object.hasOwn(unranked,symbol)?unranked[symbol]:null};
}

export type EwomListRow={symbol:string;name:string;score:number;industry:string;price:number|null;change:number|null;signals:Record<string,number>;raw:EwomRaw|null};
/** Every ranked stock, best first, joined with the last completed session's name, close and change. */
export function ewomList(file:EwomFile,catalog:{session:string;rows:{symbol:string;name:string;session?:{close:number;change:number|null}}[]}|null){
 const listing=new Map((catalog?.rows??[]).map(r=>[r.symbol,r]));
 const rows:EwomListRow[]=[];
 for(const [symbol,r] of Object.entries(file.rows)){
  if(r.score==null)continue;
  const l=listing.get(symbol);
  rows.push({symbol,name:l?.name??symbol,score:r.score,industry:r.industry,price:l?.session?.close??null,change:l?.session?.change??null,signals:r.signals,raw:r.raw??null});
 }
 rows.sort((a,b)=>b.score-a.score||a.symbol.localeCompare(b.symbol));
 const {rows:_ignored,unranked:_unranked,...meta}=file;void _ignored;void _unranked;
 return {...meta,session:catalog?.session??null,rows};
}

let listCache:{at:number;etag:string;data:ReturnType<typeof ewomList>}|null=null;
/** Cached for 15 minutes per published file: joining with the full catalog is the expensive part. */
export async function readEwomList(bucket:SnapshotBucket,now=Date.now()){
 const file=await readEwom(bucket);if(!file)return null;
 const etag=cached?.etag??"";
 if(listCache&&listCache.etag===etag&&now-listCache.at<15*60000)return listCache.data;
 const data=ewomList(file,await readRegularCatalog(bucket).catch(()=>null));
 listCache={at:now,etag,data};return data;
}
