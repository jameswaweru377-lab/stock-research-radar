import type {SnapshotBucket} from "./store";

/** Monthly EWOM quality rank (published by the ewom-monthly workflow). Parsed once per object version. */
const key="ewom/latest.json";
let cached:{etag:string;data:EwomFile}|null=null;
export type EwomRow={score:number|null;focused:number|null;industry:string;signals:Record<string,number>};
export type EwomFile={version:1;asof:string;month:string;generatedAt:string;stocks:number;tier:string;test:Record<string,unknown>;signalLabels:Record<string,string>;forward:{score:Record<string,unknown>;focused:Record<string,unknown>;spread:Record<string,unknown>;months:unknown[]};rows:Record<string,EwomRow>};

export async function readEwom(bucket:SnapshotBucket):Promise<EwomFile|null>{
 const head=await bucket.head(key);if(!head||head.size<2||head.size>16*1024*1024)return null;
 if(cached?.etag===head.etag)return cached.data;
 const body=await bucket.get(key,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 if(!body?.arrayBuffer)return null;
 const data=JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as EwomFile;
 if(data?.version!==1||typeof data.rows!=="object")return null;
 cached={etag:head.etag,data};return data;
}

/** One stock's rank plus the shared context (no other stocks' rows). */
export function ewomFor(file:EwomFile,symbol:string){
 const {rows,...meta}=file;
 return {...meta,row:Object.hasOwn(rows,symbol)?rows[symbol]:null};
}
