import {expect,it,vi} from "vitest";
import {buildExtended,backfillExtended,readExtended} from "./extended";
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
  const u=new URL(String(input));if(u.pathname.endsWith("/news"))return Response.json({news:[]});if(u.pathname.includes("corporate-actions"))return Response.json({corporate_actions:{}});count++;
  const symbols=u.searchParams.get("symbols")!.split(",");
  expect(symbols.length).toBeLessThanOrEqual(500);
  return Response.json({bars:{[symbols[0]]:[{t:"2026-12-07T09:00:00Z",c:12,h:13,l:11,v:5000,n:20,vw:12}]},next_page_token:count===1?"next":null});
 });
 // 3 bar pages + 1 news + 1 reverse-split lookup.
 await expect(buildExtended(env,bucket,now,fetcher,async()=>{})).resolves.toMatchObject({requests:5});
 const params=new URLSearchParams({mode:"pre-market"});
 const saved=await readExtended(bucket,params);
 expect(saved?.rows[0]).toMatchObject({price:12,regularClose:10,volume:5000,dollarVolume:60000,trades:20});
 expect(saved?.rows[0].change).toBeCloseTo(20);
 expect(fetcher).toHaveBeenCalledTimes(5);
 await expect(buildExtended(env,bucket,new Date("2026-12-07T10:30:00Z"),async()=>new Response("error",{status:500}),async()=>{})).rejects.toThrow();
 expect(await readExtended(bucket,params)).toEqual(saved);
});
it("records explicit overnight entitlement denial without fabricating prices",async()=>{
 const bucket=fixture();
 await buildExtended(env,bucket,new Date("2026-12-07T02:15:00Z"),async()=>new Response("forbidden",{status:403}),async()=>{});
 expect(await readExtended(bucket,new URLSearchParams({mode:"overnight"}))).toMatchObject({status:"unavailable",reason:"Unavailable on current data plan",rows:[]});
});
it("backfills the last finished after-hours session on a weekend once, then skips it",async()=>{
 const bucket=fixture();const sunday=new Date("2026-12-06T19:00:00Z");
 const fetcher=vi.fn<typeof fetch>(async input=>{
  const u=new URL(String(input));if(u.pathname.endsWith("/news"))return Response.json({news:[]});const symbols=u.searchParams.get("symbols")!.split(",");
  expect(u.searchParams.get("feed")).toBe("sip");
  expect(u.searchParams.get("start")).toBe("2026-12-04T21:00:00.000Z");
  return Response.json({bars:{[symbols[0]]:[{t:"2026-12-05T00:00:00Z",c:9.5,h:10,l:9,v:8000,n:40,vw:9.6}]},next_page_token:null});
 });
 await expect(backfillExtended(env,bucket,sunday,fetcher,async()=>{})).resolves.toMatchObject({phase:"after-hours",session:"2026-12-04"});
 const saved=await readExtended(bucket,new URLSearchParams({mode:"after-hours"}));
 expect(saved).toMatchObject({session:"2026-12-04",asOf:"2026-12-05T01:00:00.000Z",status:"ok"});
 expect(saved?.rows[0]).toMatchObject({symbol:"X0",price:9.5,regularClose:10});
 expect(saved?.rows[0].change).toBeCloseTo(-5);
 const calls=fetcher.mock.calls.length;
 await expect(backfillExtended(env,bucket,new Date("2026-12-06T19:15:00Z"),fetcher,async()=>{})).resolves.toBeNull();
 expect(fetcher.mock.calls.length).toBe(calls);
 await expect(backfillExtended(env,bucket,new Date("2026-12-07T10:15:00Z"),fetcher,async()=>{})).resolves.toBeNull();
});
it("builds regular-live using prior close and a 15-minute initial bucket",async()=>{
 const bucket=fixture();
 const fetcher=vi.fn<typeof fetch>(async input=>{
  const u=new URL(String(input)),symbols=u.searchParams.get("symbols")!.split(",");
  expect(u.searchParams.get("feed")).toBe("sip");
  expect(u.searchParams.get("timeframe")).toBe("15Min");
  expect(u.searchParams.get("start")).toBe("2026-12-07T14:30:00.000Z");
  return Response.json({bars:{[symbols[0]]:[{t:"2026-12-07T14:30:00Z",c:12,h:13,l:11,v:5000,n:200,vw:12}]},next_page_token:null});
 });
 await expect(buildExtended(env,bucket,new Date("2026-12-07T15:00:00Z"),fetcher,async()=>{})).resolves.toMatchObject({phase:"regular",session:"2026-12-07",requests:2});
 const saved=await readExtended(bucket,new URLSearchParams({mode:"regular"}));
 expect(saved?.rows[0].change).toBeCloseTo(20);
});
