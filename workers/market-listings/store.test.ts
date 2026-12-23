import {expect,it,vi} from "vitest";
import {encodeSnapshot,publishSnapshot,readSnapshot,snapshotIndexVersion,upgradeSnapshotIndex,repairSnapshotAssociations,type SnapshotBucket} from "./store";
import {buildSnapshot} from "./snapshot";
import type {SnapshotMeta,SnapshotRow} from "../../src/lib/market/listing-snapshot";
import {gzipSync,gunzipSync} from "node:zlib";
import {performance} from "node:perf_hooks";
const meta:SnapshotMeta={version:1,session:"2026-12-04",generatedAt:"2026-12-04T21:30:00Z",total:13270,covered:13270,requests:54,source:"fixture",benchmarkReturn:0.1,financialAvailable:false,exchanges:["Nasdaq"]};
const rows:SnapshotRow[]=Array.from({length:meta.total},(_,i)=>({symbol:`X${i}`,name:`Example ${i}`,exchange:"Nasdaq",...(i<24?{sector:"Technology"}:{}),session:{date:meta.session,close:100,change:1,volume:20000-i,relativeVolume:1.1,closes:[96,97,98,99,100],sparkline:[0,1,2,3,4]},screen:{symbol:`X${i}`,name:`Example ${i}`,exchange:"Nasdaq",cik:i===0?"0001045810":"",status:"ok",latestClose:100,retrievedAt:meta.generatedAt,returnPercent:1,relativePercentPoints:0.9,reason:null}}));
function bucketFixture(encoded=encodeSnapshot(meta,rows)){
 let bytes=encoded.bytes,metadata:Record<string,string>=encoded.metadata,etag="initial";let transferred=0;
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
it("stores the catalog in chunks, so no single unpack grows with the number of listings",()=>{
 const encoded=encodeSnapshot(meta,rows),n=Number(encoded.metadata.indexBytes);
 const index=JSON.parse(gunzipSync(encoded.bytes.subarray(0,n)).toString("utf8"));
 expect(index.all).toHaveLength(Math.ceil(meta.total/2000));
 expect(Math.max(...index.all.map(([,length]:[number,number])=>length))).toBeLessThan(encoded.bytes.length/3);
});
it("still reads a generation that kept the catalog as one block, and rewrites it in chunks",async()=>{
 const encoded=encodeSnapshot(meta,rows),n=Number(encoded.metadata.indexBytes),data=encoded.bytes.subarray(n);
 const index=JSON.parse(gunzipSync(encoded.bytes.subarray(0,n)).toString("utf8")),block=gzipSync(JSON.stringify(rows));
 const legacyIndex=gzipSync(JSON.stringify({...index,all:[data.length,block.length]}));
 const f=bucketFixture({bytes:Buffer.concat([legacyIndex,data,block]),metadata:{...encoded.metadata,indexBytes:String(legacyIndex.length),indexVersion:"4"}});
 const search=await readSnapshot(f.bucket,new URLSearchParams({q:"X13269"}));
 expect(search&&"rows" in search&&search.rows[0].symbol).toBe("X13269");
 expect(await upgradeSnapshotIndex(f.bucket,f.head())).toMatchObject({stored:true});
 const again=await readSnapshot(f.bucket,new URLSearchParams({q:"X13269",by:"change",dir:"asc"}));
 expect(again&&"rows" in again&&again.rows[0].symbol).toBe("X13269");
});
it("applies your own screener filters from the link, and leaves rows without the figure out",async()=>{
 const f=bucketFixture();
 const table=async(params:Record<string,string>)=>{const r=await readSnapshot(f.bucket,new URLSearchParams({mode:"history",...params}));return r&&"table" in r?r.table:null;};
 expect((await table({f:"price:min:50"}))?.total).toBe(meta.total);
 expect((await table({f:"price:max:50"}))?.total).toBe(0);
 // No SEC file: every row lacks P/E, so a P/E limit matches nothing rather than everything.
 expect((await table({f:"pe:max:15"}))?.total).toBe(0);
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

it("serves an exact symbol and at most eight ranked sector peers without reading the full 13k-row object",async()=>{
 const f=bucketFixture();
 const result=await readSnapshot(f.bucket,new URLSearchParams({peer:"X0"}));
 expect(result).toMatchObject({lookupVersion:2,session:meta.session,rows:[{symbol:"X0",cik:"0001045810",session:{close:100}}],peers:Array.from({length:8},(_,i)=>expect.objectContaining({symbol:"X"+(i+1),sector:"Technology"}))});
 expect(f.bucket.get).toHaveBeenCalledTimes(3);expect(f.transferred()).toBeLessThan(24000);
 const batch=await readSnapshot(f.bucket,new URLSearchParams({symbols:"X0,X13269"}));
 expect(batch&&"rows" in batch&&batch.rows.map(r=>r.symbol).sort()).toEqual(["X0","X13269"]);
 expect(await readSnapshot(f.bucket,new URLSearchParams({symbols:"X0,INVALID!"}))).toBeNull();
});
// Create an old index and single gzip array as it was published before v5.
function legacySnapshot(sample:SnapshotRow[],m:SnapshotMeta,version="4"){
 const encoded=encodeSnapshot(m,sample),n=Number(encoded.metadata.indexBytes);
 const original=JSON.parse(gunzipSync(encoded.bytes.subarray(0,n)).toString("utf8"));
 const data=encoded.bytes.subarray(n),all=gzipSync(JSON.stringify(sample));
 const legacyIndex=gzipSync(JSON.stringify({...original,capPages:undefined,all:[data.length,all.length],...(version==="1"?{lookup:undefined,peers:undefined}: {})}));
 return {bytes:Buffer.concat([legacyIndex,data,all]),metadata:{...encoded.metadata,indexBytes:String(legacyIndex.length),indexVersion:version}};
}
it("upgrades the already-published v1 snapshot atomically without calling any providers or changing quote rows",async()=>{
 const f=bucketFixture(legacySnapshot(rows,meta,"1"));
 expect(await readSnapshot(f.bucket,new URLSearchParams({peer:"X0"}))).toBeNull();
 const before=await readSnapshot(f.bucket,new URLSearchParams({page:"1"}));
 const upgraded=await upgradeSnapshotIndex(f.bucket,f.head());
 expect(upgraded).toMatchObject({stored:true,meta:{session:meta.session,generatedAt:meta.generatedAt}});
 expect(f.head().customMetadata?.indexVersion).toBe(snapshotIndexVersion);
 expect(await readSnapshot(f.bucket,new URLSearchParams({page:"1"}))).toEqual(before);
 expect(await readSnapshot(f.bucket,new URLSearchParams({peer:"X0"}))).toMatchObject({rows:[{symbol:"X0",session:{close:100}}]});
});
it("accepts the concurrently published v5 range-array index and upgrades without changing rows",async()=>{
 const encoded=encodeSnapshot(meta,rows);
 const f=bucketFixture({...encoded,metadata:{...encoded.metadata,indexVersion:"5"}});
 const before=await readSnapshot(f.bucket,new URLSearchParams({q:"X13269"}));
 expect(before).toMatchObject({matches:1,rows:[{symbol:"X13269"}]});
 expect(await upgradeSnapshotIndex(f.bucket,f.head())).toMatchObject({stored:true});
 expect(f.head().customMetadata?.indexVersion).toBe(snapshotIndexVersion);
 expect(await readSnapshot(f.bucket,new URLSearchParams({q:"X13269"}))).toEqual(before);
});
it("reads and upgrades a legacy catalog whose inflated size exceeds the Worker Buffer limit",async()=>{
 // Synthetic text in screen-only fields exercises >32 MiB without inventing live data.
 const reason='Fixture with "quotes", braces {[]}, backslash \\ and Unicode é '.repeat(42);
 const sample=rows.map((r,i)=>({...r,...(i===rows.length-1?{symbol:"NVDA"}:{}),screen:{...r.screen,symbol:i===rows.length-1?"NVDA":r.symbol,reason}}));
 expect(Buffer.byteLength(JSON.stringify(sample))).toBeGreaterThan(32*1024*1024);
 const f=bucketFixture(legacySnapshot(sample,meta));
 const search=()=>readSnapshot(f.bucket,new URLSearchParams({q:"NVDA"}));
 expect(await search()).toMatchObject({matches:1,rows:[{symbol:"NVDA",session:{close:100}}]});
 expect(await upgradeSnapshotIndex(f.bucket,f.head())).toMatchObject({stored:true});
 expect(f.head().customMetadata?.indexVersion).toBe(snapshotIndexVersion);
 expect(await search()).toMatchObject({matches:1,rows:[{symbol:"NVDA",session:{close:100}}]});
 const history=await readSnapshot(f.bucket,new URLSearchParams({mode:"history",q:"NVDA"}));
 expect(history).toMatchObject({table:{total:1,rows:[{symbol:"NVDA",reason}]}});
},30000);

it("repairs missing SEC associations on the existing snapshot without changing quote data or fetching twice",async()=>{
 const f=bucketFixture(),before=await readSnapshot(f.bucket,new URLSearchParams({page:"1"}));
 const catalog=vi.fn(async()=>[{symbol:"X1",name:"Example 1",exchange:"Nasdaq",cik:"0000123456"}]);
 expect(await repairSnapshotAssociations(f.bucket,f.head(),catalog)).toMatchObject({stored:true});
 expect(await readSnapshot(f.bucket,new URLSearchParams({symbols:"X1"}))).toMatchObject({rows:[{symbol:"X1",cik:"0000123456",session:rows[1].session}]});
 const after=await readSnapshot(f.bucket,new URLSearchParams({page:"1"}));
 expect(after).toMatchObject({rows:before&&"rows" in before?before.rows:[]});
 expect(await repairSnapshotAssociations(f.bucket,f.head(),catalog)).toMatchObject({stored:false});
 expect(catalog).toHaveBeenCalledTimes(1);
});

import {loadSecAssociations} from "./snapshot";
it("does not contact SEC or its limiter with incomplete or explicitly disabled configuration",async()=>{
 const env={RADAR_SEC_ASSOCIATIONS_ENABLED:"true",RADAR_SEC_LIMIT_TOKEN:"a".repeat(43),SEC_USER_AGENT:"Example example@example.com",SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_example"};
 const fetcher=vi.fn<typeof fetch>();
 for(const name of Object.keys(env))expect(await loadSecAssociations({...env,[name]:""},fetcher,new Date(meta.generatedAt))).toEqual([]);
 expect(await loadSecAssociations({...env,RADAR_SEC_ASSOCIATIONS_ENABLED:"false"},fetcher,new Date(meta.generatedAt))).toEqual([]);
 expect(fetcher).not.toHaveBeenCalled();
});
it("hides previously stored CIKs on bounded lookup when SEC is disabled",async()=>{
 const f=bucketFixture();
 const result=await readSnapshot(f.bucket,new URLSearchParams({peer:"X0"}),false);
 expect(result).toMatchObject({rows:[{symbol:"X0",session:rows[0].session}]});
 expect(result&&"rows" in result&&result.rows[0]).not.toHaveProperty("cik");
 expect(f.bucket.get).toHaveBeenCalledTimes(3);
});

it("reads the background-ranked movers from one bounded slice, without warrants or small companies",async()=>{
 const big=rows.map((r,i)=>({...r,name:i===0?"X0 Acquisition - Warrant":r.name,marketCap:i===1?1e8:5e9,session:{...r.session!,volume:r.session!.volume*10}}));
 const f=bucketFixture(encodeSnapshot(meta,big));
 const result=await readSnapshot(f.bucket,new URLSearchParams({mode:"movers",side:"gainers"}));
 expect(result&&"rows" in result&&result.rows).toHaveLength(20);
 expect(result&&"rows" in result&&result.rows.map(r=>r.symbol)).not.toContain("X0");
 expect(result&&"rows" in result&&result.rows.map(r=>r.symbol)).not.toContain("X1");
 expect(result&&"covered" in result&&result.covered).toBeLessThanOrEqual(result&&"total" in result?result.total:0);
 expect(result&&"total" in result&&result.total).toBe(rows.length-1);
 expect(f.bucket.get).toHaveBeenCalledTimes(2);
 expect(f.transferred()).toBeLessThan(24000);
});

it("serves only explicitly classified ETFs from a dedicated bounded subset",async()=>{
 const sample=rows.map((row,i)=>i<32?{...row,etf:true,session:{...row.session!,change:i}}:row);
 const f=bucketFixture(encodeSnapshot(meta,sample));
 expect(await readSnapshot(f.bucket,new URLSearchParams({mode:"etfs"}))).toMatchObject({etfVersion:1,etfTotal:32,matches:32,pages:2,rows:[...Array.from({length:30},(_,i)=>expect.objectContaining({symbol:"X"+(31-i),etf:true}))]});
 expect(f.bucket.get).toHaveBeenCalledTimes(2);expect(f.transferred()).toBeLessThan(24000);
 expect(await readSnapshot(f.bucket,new URLSearchParams({mode:"etfs",q:"X31"}))).toMatchObject({matches:1,rows:[{symbol:"X31",etf:true}]});
 expect(await readSnapshot(f.bucket,new URLSearchParams({mode:"etfs",q:"X100"}))).toMatchObject({matches:0,rows:[]});
});
it("merges one-year beta into screener rows, leaving rows outside the momentum universe empty",async()=>{
 const metrics={volume:1,estimatedDollarVolume:null,weekReturn:null,monthReturn:null,relativeVolume:null,rsi:null,atrPercent:null,high20:null,low20:null,beta20:3};
 const small=rows.slice(0,3).map(r=>({...r,screen:{...r.screen,metrics}}));
 const f=bucketFixture(encodeSnapshot({...meta,total:3,covered:3},small));
 const r=await readSnapshot(f.bucket,new URLSearchParams({mode:"history",list:"beta"}),true,null,{X0:1.4,X1:0.8});
 const table=r&&"table" in r?r.table:null;
 expect(table?.rows.map(row=>[row.symbol,row.metrics?.beta1y])).toEqual([["X0",1.4]]);
});

it("matches Similar companies on SEC industry code, so SanDisk sits with storage makers, and falls back to sector",async()=>{
 const m={...meta,total:9,covered:9};
 const storage={sic:"3572",description:"Computer Storage Devices"};
 const make=(symbol:string,volume:number,industry?:{sic:string;description:string}):SnapshotRow=>({symbol,name:symbol+" Inc",exchange:"Nasdaq",sector:"Technology",...(industry?{industry}:{}),session:{date:m.session,close:100,change:1,volume,relativeVolume:1,closes:[96,97,98,99,100],sparkline:[0,1,2,3,4]},screen:{symbol,name:symbol+" Inc",exchange:"Nasdaq",cik:"",status:"ok",latestClose:100,retrievedAt:m.generatedAt,returnPercent:1,relativePercentPoints:0.9,reason:null}});
 // The busiest Technology names are not storage companies: the old sector match put them first.
 const sample=[make("NVDA",900,{sic:"3674",description:"Semiconductors & Related Devices"}),make("AAPL",800,{sic:"3571",description:"Electronic Computers"}),make("MSFT",700,{sic:"7372",description:"Services-Prepackaged Software"}),make("AMD",600,{sic:"3674",description:"Semiconductors & Related Devices"}),make("SNDK",500,storage),make("WDC",400,storage),make("STX",300,storage),make("NTAP",200,storage),make("PSTG",100,storage)];
 const f=bucketFixture(encodeSnapshot(m,sample));
 const sandisk=await readSnapshot(f.bucket,new URLSearchParams({peer:"SNDK"}));
 const peers=sandisk&&"peers" in sandisk?sandisk.peers!.map(p=>p.symbol):[];
 console.log("SanDisk Similar companies:",JSON.stringify({basis:sandisk&&"peerBasis" in sandisk?sandisk.peerBasis:null,industry:sandisk&&"peerIndustry" in sandisk?sandisk.peerIndustry:null,peers}));
 expect(sandisk).toMatchObject({peerBasis:"industry",peerIndustry:"Computer Storage Devices"});
 expect(peers).toEqual(["WDC","STX","NTAP","PSTG"]);
 // Only one other semiconductor company: too few, so NVDA keeps the busiest Technology names.
 const nvidia=await readSnapshot(f.bucket,new URLSearchParams({peer:"NVDA"}));
 expect(nvidia).toMatchObject({peerBasis:"sector"});
 expect(nvidia&&"peers" in nvidia&&nvidia.peers!.map(p=>p.symbol)).toEqual(["AAPL","MSFT","AMD","SNDK","WDC","STX","NTAP","PSTG"]);
 expect(nvidia&&"peerIndustry" in nvidia?nvidia.peerIndustry:undefined).toBeUndefined();
});
it("leaves today's snapshot as it was when SEC industries are unknown",async()=>{
 const f=bucketFixture();
 const result=await readSnapshot(f.bucket,new URLSearchParams({peer:"X0"}));
 expect(result).toMatchObject({peerBasis:"sector"});
 expect(result&&"peerIndustry" in result?result.peerIndustry:undefined).toBeUndefined();
});

it("uses deeper same-industry listings for Snowflake without changing the eight-card peer preview",async()=>{
 const sample=rows.slice(0,40).map((r,i)=>({...r,industry:{sic:"3572",description:"Storage"},screen:{...r.screen,cik:String(i+1).padStart(10,"0")}}));
 const m={...meta,total:sample.length,covered:sample.length};
 const f=bucketFixture(encodeSnapshot(m,sample));
 const cached={version:1 as const,fetchedAt:new Date().toISOString(),source:"fixture",fiscalYear:"CY"+(new Date().getUTCFullYear()-1),balanceSheet:"CY2025Q4I",byTicker:{}};
 // Assert the stored groups and the visible preview independently of calendar-frame freshness.
 const encoded=encodeSnapshot(m,sample),n=Number(encoded.metadata.indexBytes);
 const idx=JSON.parse(gunzipSync(encoded.bytes.subarray(0,n)).toString("utf8"));
 const [offset,len]=idx.industries["3572"];
 const saved=JSON.parse(gunzipSync(encoded.bytes.subarray(n+offset,n+offset+len)).toString("utf8"));
 expect(saved.map((row:{symbol:string})=>row.symbol)).toEqual(sample.slice(0,32).map(row=>row.symbol));
 const peer=await readSnapshot(f.bucket,new URLSearchParams({peer:"X0"}),true,cached);
 expect(peer).toMatchObject({peerBasis:"industry",peers:sample.slice(1,9).map(row=>expect.objectContaining({symbol:row.symbol}))});
 const old=bucketFixture({...encoded,metadata:{...encoded.metadata,indexVersion:"8"}});
 const oldPeer=await readSnapshot(old.bucket,new URLSearchParams({peer:"X0"}));
 expect(await upgradeSnapshotIndex(old.bucket,old.head())).toMatchObject({stored:true});
 expect(await readSnapshot(old.bucket,new URLSearchParams({peer:"X0"}))).toEqual(oldPeer);
});

it("pages through completed market caps using two range reads, ignoring larger trading volumes",async()=>{
 const sample=rows.slice(0,36).map((r,i)=>({...r,marketCap:i===0?undefined:i===1?0:i===2?NaN:i*1e9}));
 const f=bucketFixture(encodeSnapshot({...meta,total:sample.length},sample));
 const first=await readSnapshot(f.bucket,new URLSearchParams({by:"marketCap",dir:"desc"}));
 const second=await readSnapshot(f.bucket,new URLSearchParams({by:"marketCap",dir:"desc",page:"2"}));
 expect(first).toMatchObject({page:1,pages:2,matches:36,sort:{key:"marketCap",asc:false}});
 expect(first&&"rows" in first&&first.rows.map(r=>r.symbol)).toEqual(Array.from({length:30},(_,i)=>"X"+(35-i)));
 expect(second&&"rows" in second&&second.rows.map(r=>r.symbol)).toEqual(["X5","X4","X3","X0","X1","X2"]);
 expect(f.bucket.get).toHaveBeenCalledTimes(4);
});

it("sorts an older completed snapshot globally before its cap index is rebuilt",async()=>{
 const sample=rows.slice(0,35).map((r,i)=>({...r,marketCap:i*1e9}));
 const f=bucketFixture(legacySnapshot(sample,{...meta,total:sample.length},"9"));
 const result=await readSnapshot(f.bucket,new URLSearchParams({by:"marketCap"}));
 expect(result).toMatchObject({rows:[expect.objectContaining({symbol:"X34"}),...Array.from({length:29},(_,i)=>expect.objectContaining({symbol:"X"+(33-i)}))]});
});

it("screens the saved full catalog with same-session historical trend evidence, not stale or incomplete sidecars",async()=>{
 const f=bucketFixture();
 const key="screener-trends-v1";
 const fixture={version:1,session:meta.session,source:"Alpaca SIP daily",adjustmentMethod:"split",retrievedAt:meta.generatedAt,
  anchors:{fiveDay:"2026-11-27",fortnight:"2026-11-20",halfYear:"2026-06-04",yearReturn:"2025-12-04",twoYear:"2024-12-04"},
  fingerprint:"fixture",total:meta.total,processed:meta.total,bySymbol:{X13269:{close:100,returns:{fiveDay:25,fortnight:-20,halfYear:10,yearReturn:-10,twoYear:100}},X13268:{close:99,returns:{fiveDay:25,fortnight:-20,halfYear:10,yearReturn:-10,twoYear:100}}}};
 let data:unknown=fixture;
 const origHead=f.bucket.head.bind(f.bucket),origGet=f.bucket.get.bind(f.bucket);
 const head=()=>({etag:"trend",size:Buffer.byteLength(JSON.stringify(data)),customMetadata:{session:meta.session}});
 f.bucket.head=async k=>k===key?head():origHead(k);
 f.bucket.get=async(k,opts)=>k===key?{...head(),arrayBuffer:async()=>Uint8Array.from(Buffer.from(JSON.stringify(data))).buffer}:origGet(k,opts);
 const query=new URLSearchParams({mode:"history",f:"twoYear:min:0.01"});
 const ready=await readSnapshot(f.bucket,query);
 expect(ready).toMatchObject({trendCoverage:{status:"ready",available:{twoYear:1}},table:{total:1,rows:[{symbol:"X13269"}]}});
 data={...fixture,session:"2026-12-03"};
 expect(await readSnapshot(f.bucket,query)).toMatchObject({trendCoverage:{status:"pending"},table:{total:0}});
 data={...fixture,processed:meta.total-1};
 expect(await readSnapshot(f.bucket,query)).toMatchObject({trendCoverage:{status:"pending"},table:{total:0}});
});
