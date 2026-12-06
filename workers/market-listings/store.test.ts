import {expect,it,vi} from "vitest";
import {encodeSnapshot,publishSnapshot,readSnapshot,type SnapshotBucket} from "./store";
import {buildSnapshot} from "./snapshot";
import type {SnapshotMeta,SnapshotRow} from "../../src/lib/market/listing-snapshot";
import {performance} from "node:perf_hooks";
const meta:SnapshotMeta={version:1,session:"2026-12-04",generatedAt:"2026-12-04T21:30:00Z",total:13270,covered:13270,requests:54,source:"fixture",benchmarkReturn:0.1,financialAvailable:false,exchanges:["Nasdaq"]};
const rows:SnapshotRow[]=Array.from({length:meta.total},(_,i)=>({symbol:`X${i}`,name:`Example ${i}`,exchange:"Nasdaq",session:{date:meta.session,close:100,change:1,volume:20000-i,relativeVolume:1.1,closes:[96,97,98,99,100],sparkline:[0,1,2,3,4]},screen:{symbol:`X${i}`,name:`Example ${i}`,exchange:"Nasdaq",cik:"",status:"ok",latestClose:100,retrievedAt:meta.generatedAt,returnPercent:1,relativePercentPoints:0.9,reason:null}}));
function bucketFixture(){
 const encoded=encodeSnapshot(meta,rows);let bytes=encoded.bytes,metadata=encoded.metadata,etag="initial";let transferred=0;
 const head=()=>({etag,size:bytes.length,customMetadata:metadata});
 const bucket:SnapshotBucket={head:vi.fn(async()=>head()),get:vi.fn(async(_,opts)=>{if(opts.onlyIf.etagMatches!==etag)return null;const slice=bytes.subarray(opts.range.offset,opts.range.offset+opts.range.length);transferred+=slice.length;return {...head(),arrayBuffer:async()=>Uint8Array.from(slice).buffer};}),put:vi.fn(async(_,body,opts)=>{if("etagMatches" in opts.onlyIf&&opts.onlyIf.etagMatches!==etag)return null;bytes=Buffer.from(body);metadata=opts.customMetadata as typeof metadata;etag="next";return head();})};
 return {bucket,head,bytes:()=>bytes.length,transferred:()=>transferred};
}
it("serves 30-ranked rows, paginates 13,270 listings, and searches globally using only stored data",async()=>{
 const f=bucketFixture();const started=performance.now();let pageReads=0;
 for(let repeat=0;repeat<3;repeat++)for(let page=1;page<=10;page++){const result=await readSnapshot(f.bucket,new URLSearchParams({page:String(page)}));expect(result&&"rows" in result&&result.rows[0].symbol).toBe(`X${(page-1)*30}`);pageReads++;}
 const elapsed=performance.now()-started,transferred=f.transferred();expect(f.bucket.get).toHaveBeenCalledTimes(60);expect(transferred/pageReads).toBeLessThan(16000);
 const search=await readSnapshot(f.bucket,new URLSearchParams({q:"X13269"}));expect(search&&"rows" in search&&search.rows[0].symbol).toBe("X13269");
 const screen=await readSnapshot(f.bucket,new URLSearchParams({mode:"history",list:"gainers",q:"X13269"}));expect(screen&&"table" in screen&&screen.table.rows[0].symbol).toBe("X13269");
 console.info(JSON.stringify({fixtureRows:meta.total,objectBytes:f.bytes(),pageReads,msPerPage:elapsed/pageReads,bytesPerPage:transferred/pageReads,providerRequests:0}));
});
it("never overwrites the existing snapshot on an older date or failed conditional write",async()=>{
 const f=bucketFixture();const old=f.head();expect(await publishSnapshot(f.bucket,meta,rows,old)).toBe(false);expect(f.bucket.put).not.toHaveBeenCalled();
 expect(await publishSnapshot(f.bucket,{...meta,session:"2026-12-07"},rows,{...old,etag:"wrong"})).toBe(false);expect(f.head().etag).toBe("initial");
});
it("stops on a failed Alpaca batch without a retry or publication",async()=>{
 const common="Security Name|Test Issue|ETF";const nasdaq=`Symbol|${common}\nNVDA|Nvidia|N|N\nFile Creation Time: 1206202612:00|`;
 const other=`ACT Symbol|${common}|Exchange\nSPY|ETF|N|Y|P\nFile Creation Time: 1206202612:00|`;
 const fetcher=vi.fn<typeof fetch>(async url=>String(url).includes("nasdaqlisted")?new Response(nasdaq):String(url).includes("otherlisted")?new Response(other):new Response("rate limit",{status:429}));
 await expect(buildSnapshot({ALPACA_API_KEY:"test",ALPACA_API_SECRET:"test"},new Date(meta.generatedAt),fetcher,async()=>{})).rejects.toThrow("429");expect(fetcher).toHaveBeenCalledTimes(3);
});
