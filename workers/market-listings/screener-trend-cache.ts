import {screenerTrendKeys,trendAnchors,type ScreenerTrendKey,type ScreenerTrendReturns} from "../../src/lib/studio/market-table-metrics";
import type {SnapshotBucket} from "./store";

export const trendCacheKey="screener-trends-v1";
const maxBytes=8*1024*1024;
const maxRows=25000;
export type TrendCache={
 version:1;session:string;source:"Alpaca SIP daily";adjustmentMethod:"split";retrievedAt:string;
 anchors:Record<ScreenerTrendKey,string>;fingerprint:string;total:number;processed:number;
 bySymbol:Record<string,{close:number;returns:ScreenerTrendReturns}>;
};
export async function readTrendCache(bucket:SnapshotBucket,head?:Awaited<ReturnType<SnapshotBucket["head"]>>):Promise<TrendCache|null>{
 const object=head===undefined?await bucket.head(trendCacheKey):head;
 if(!object||object.size<1||object.size>maxBytes)return null;
 const body=await bucket.get(trendCacheKey,{range:{offset:0,length:object.size},onlyIf:{etagMatches:object.etag}});
 if(!body?.arrayBuffer)return null;
 const file=JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as TrendCache;
 const anchors=typeof file?.session==="string"?trendAnchors(file.session):null;
 if(file?.version!==1||file.source!=="Alpaca SIP daily"||file.adjustmentMethod!=="split"||!anchors||
  screenerTrendKeys.some(key=>file.anchors?.[key]!==anchors[key])||!Number.isFinite(Date.parse(file.retrievedAt))||
  typeof file.fingerprint!=="string"||!Number.isSafeInteger(file.total)||file.total<1||file.total>maxRows||
  !Number.isSafeInteger(file.processed)||file.processed<0||file.processed>file.total||
  !file.bySymbol||typeof file.bySymbol!=="object"||Array.isArray(file.bySymbol)||Object.keys(file.bySymbol).length>file.processed)return null;
 return file;
}
export async function saveTrendCache(bucket:SnapshotBucket,file:TrendCache,previous:Awaited<ReturnType<SnapshotBucket["head"]>>){
 const bytes=new TextEncoder().encode(JSON.stringify(file));
 if(bytes.length>maxBytes)throw Error("Screener trend cache exceeds size limit");
 if(previous?.customMetadata?.session&&previous.customMetadata.session>file.session)return false;
 return !!await bucket.put(trendCacheKey,bytes,{customMetadata:{session:file.session,complete:file.processed===file.total?"1":"0",processed:String(file.processed),total:String(file.total)},
  onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:"*"}});
}
export function savedTrendReturns(file:TrendCache,symbol:string,close:number|null):ScreenerTrendReturns|undefined{
 if(!Object.hasOwn(file.bySymbol,symbol)||typeof close!=="number"||!Number.isFinite(close)||close<=0)return undefined;
 const evidence=file.bySymbol[symbol];
 if(evidence?.close!==close||!evidence.returns)return undefined;
 return Object.fromEntries(screenerTrendKeys.map(key=>{const value=evidence.returns[key];return [key,typeof value==="number"&&Number.isFinite(value)?value:null];})) as ScreenerTrendReturns;
}
