import {gzipSync,gunzipSync} from "node:zlib";
import {MARKET_PAGE_SIZE,pageMarketListings} from "../../src/lib/market/listing-browser";
import {screenMarket,parseMarketQuery} from "../../src/lib/studio/market-screener";
import type {SnapshotMeta,SnapshotRow} from "../../src/lib/market/listing-snapshot";
const key="market-listings-v1";
const maxObject=16*1024*1024;
// Minimal structural interface permits deterministic tests without a cloud binding.
type Head={etag:string;size:number;customMetadata?:Record<string,string>};
type Body=Head&{arrayBuffer?:()=>Promise<ArrayBuffer>};
export interface SnapshotBucket{head(key:string):Promise<Head|null>;get(key:string,options:{range:{offset:number;length:number};onlyIf:{etagMatches:string}}):Promise<Body|null>;put(key:string,body:Uint8Array,options:{customMetadata:Record<string,string>;onlyIf:{etagMatches:string}|{etagDoesNotMatch:string}}):Promise<Head|null>}
type Range=[number,number];
type Index={meta:SnapshotMeta;pages:Range[];all:Range};
const compress=(data:unknown)=>gzipSync(JSON.stringify(data));
const decompress=<T>(data:ArrayBuffer)=>JSON.parse(gunzipSync(new Uint8Array(data),{maxOutputLength:32*1024*1024}).toString("utf8")) as T;
const listing=(row:SnapshotRow)=>{const {screen:_,...rest}=row;void _;return rest;};
export function encodeSnapshot(meta:SnapshotMeta,rows:SnapshotRow[]){
 if(meta.total!==rows.length||!rows.length)throw Error("Invalid snapshot size");
 let offset=0;const data:Uint8Array[]=[];
 const add=(value:unknown):Range=>{const bytes=compress(value),range:Range=[offset,bytes.length];data.push(bytes);offset+=bytes.length;return range;};
 const pages:Range[]=[];for(let i=0;i<rows.length;i+=MARKET_PAGE_SIZE)pages.push(add(rows.slice(i,i+MARKET_PAGE_SIZE).map(listing)));
 const all=add(rows);const index=compress({meta,pages,all} satisfies Index);
 const bytes=Buffer.concat([index,...data]);if(bytes.length>maxObject)throw Error("Snapshot exceeds size limit");
 return {bytes,metadata:{session:meta.session,indexBytes:String(index.length),generatedAt:meta.generatedAt,total:String(meta.total),covered:String(meta.covered)}};
}
export async function publishSnapshot(bucket:SnapshotBucket,meta:SnapshotMeta,rows:SnapshotRow[],previous:Head|null){
 if(previous?.customMetadata?.session&&previous.customMetadata.session>=meta.session)return false;
 // One conditional atomic R2 write, no pointer race or partially published generation.
 const {bytes,metadata}=encodeSnapshot(meta,rows);
 return !!await bucket.put(key,bytes,{customMetadata:metadata,onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:"*"}});
}
export const readHead=(bucket:SnapshotBucket)=>bucket.head(key);
async function readRange(bucket:SnapshotBucket,head:Head,offset:number,length:number){
 if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<1||offset+length>head.size||head.size>maxObject)throw Error("Invalid snapshot range");
 const body=await bucket.get(key,{range:{offset,length},onlyIf:{etagMatches:head.etag}});if(!body?.arrayBuffer)throw Error("Snapshot changed while reading");return body.arrayBuffer();
}
export async function readSnapshot(bucket:SnapshotBucket,params:URLSearchParams){
 const head=await readHead(bucket);if(!head)return null;
 const indexBytes=Number(head.customMetadata?.indexBytes);if(indexBytes>128*1024)throw Error("Invalid snapshot index");
 const index=decompress<Index>(await readRange(bucket,head,0,indexBytes));const {meta,pages,all}=index;
 if(meta.version!==1||meta.session!==head.customMetadata?.session||pages.length!==Math.ceil(meta.total/MARKET_PAGE_SIZE))throw Error("Invalid snapshot index");
 const read=<T>(range:Range)=>readRange(bucket,head,indexBytes+range[0],range[1]).then(decompress<T>);
 const q=(params.get("q")??"").trim().slice(0,80);const requested=Number(params.get("page")??1);
 if(params.get("mode")==="history"){
  const raw=Object.fromEntries(params);const rows=await read<SnapshotRow[]>(all);
  return {...meta,table:screenMarket(rows.map(r=>r.screen),parseMarketQuery(raw))};
 }
 if(q){const rows=await read<SnapshotRow[]>(all);const result=pageMarketListings(rows.map(listing),q,requested);return {...meta,rows:result.rows,page:result.page,pages:result.pages,matches:result.total};}
 const page=Math.max(1,Math.min(pages.length,Number.isSafeInteger(requested)?requested:1));
 return {...meta,page,pages:pages.length,matches:meta.total,rows:await read<SnapshotRow[]>(pages[page-1])};
}
