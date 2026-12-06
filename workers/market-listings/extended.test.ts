import {expect,it,vi} from "vitest";
import {buildExtended,readExtended} from "./extended";
import {encodeSnapshot,type SnapshotBucket} from "./store";
import type {SnapshotMeta,SnapshotRow} from "../../src/lib/market/listing-snapshot";
const date="2026-12-04",now=new Date("2026-12-07T10:15:00Z");
function fixture(){
 const rows:SnapshotRow[]=Array.from({length:501},(_,i)=>({symbol:"X"+i,name:"Example "+i,exchange:"Nasdaq",session:{date,close:10,volume:100,change:0,relativeVolume:null},screen:{symbol:"X"+i,name:"Example "+i,exchange:"Nasdaq",cik:"",status:"ok",latestClose:10,retrievedAt:now.toISOString(),returnPercent:0,relativePercentPoints:0,reason:null}}));
 const meta:SnapshotMeta={version:1,session:date,generatedAt:now.toISOString(),total:rows.length,covered:rows.length,requests:1,source:"fixture",benchmarkReturn:0,financialAvailable:false,exchanges:["Nasdaq"]};
 const encoded=encodeSnapshot(meta,rows);
 const values=new Map([["market-listings-v1",{bytes:Uint8Array.from(encoded.bytes),etag:"0",customMetadata:encoded.metadata as Record<string,string>}]]);
 const head=(k:string)=>{const v=values.get(k);return v?{etag:v.etag,size:v.bytes.length,customMetadata:v.customMetadata}:null;};
 const bucket:SnapshotBucket={head:async k=>head(k),get:async(k,o)=>{const v=values.get(k);if(!v||v.etag!==o.onlyIf.etagMatches)return null;return {...head(k)!,arrayBuffer:async()=>v.bytes.slice(o.range.offset,o.range.offset+o.range.length).buffer};},put:async(k,bytes,o)=>{values.set(k,{bytes:Uint8Array.from(bytes),etag:String(Math.random()),customMetadata:o.customMetadata});return head(k);}};
 return bucket;
}
const env={ALPACA_API_KEY:"fixture",ALPACA_API_SECRET:"fixture"};
it("chunks, follows pagination, calculates change and reads only R2; failed refresh preserves previous file",async()=>{
 const bucket=fixture();let count=0;
 const fetcher=vi.fn<typeof fetch>(async input=>{
  const u=new URL(String(input));count++;
  const symbols=u.searchParams.get("symbols")!.split(",");
  expect(symbols.length).toBeLessThanOrEqual(500);
  return Response.json({bars:{[symbols[0]]:[{t:"2026-12-07T09:00:00Z",c:12,h:13,l:11,v:5000,n:20,vw:12}]},next_page_token:count===1?"next":null});
 });
 await expect(buildExtended(env,bucket,now,fetcher,async()=>{})).resolves.toMatchObject({requests:3});
 const params=new URLSearchParams({mode:"pre-market"});
 const saved=await readExtended(bucket,params);
 expect(saved?.rows[0]).toMatchObject({price:12,regularClose:10,volume:5000,dollarVolume:60000,trades:20});
 expect(saved?.rows[0].change).toBeCloseTo(20);
 expect(fetcher).toHaveBeenCalledTimes(3);
 await expect(buildExtended(env,bucket,new Date("2026-12-07T10:30:00Z"),async()=>new Response("error",{status:500}),async()=>{})).rejects.toThrow();
 expect(await readExtended(bucket,params)).toEqual(saved);
});
it("records explicit overnight entitlement denial without fabricating prices",async()=>{
 const bucket=fixture();
 await buildExtended(env,bucket,new Date("2026-12-07T02:15:00Z"),async()=>new Response("forbidden",{status:403}),async()=>{});
 expect(await readExtended(bucket,new URLSearchParams({mode:"overnight"}))).toMatchObject({status:"unavailable",reason:"Unavailable on current data plan",rows:[]});
});
