import {describe,expect,it,vi} from "vitest";
import {attachIndustryRows,fillIndustries,industryCandidates,parseIndustry,readIndustries,refreshIndustries,type IndustryFile} from "./industries";
import {encodeSnapshot,readSnapshot,type SnapshotBucket} from "./store";
import type {SnapshotMeta,SnapshotRow} from "../../src/lib/market/listing-snapshot";
import type {Env} from "./snapshot";

const session="2026-12-04",now=new Date("2026-12-05T12:00:00Z");
const env={SEC_USER_AGENT:"Stock Research Radar ops@radar-tests.net"} as Env;
const meta:SnapshotMeta={version:1,session,generatedAt:session+"T21:30:00Z",total:9,covered:9,requests:1,source:"fixture",benchmarkReturn:0.1,financialAvailable:false,exchanges:["Nasdaq"]};
const cik=(n:number)=>String(n).padStart(10,"0");
function row(symbol:string,volume:number,id:string,extra:Partial<SnapshotRow>={}):SnapshotRow{
 return {symbol,name:symbol+" Inc",exchange:"Nasdaq",sector:"Technology",session:{date:session,close:100,change:1,volume,relativeVolume:1,closes:[96,97,98,99,100],sparkline:[0,1,2,3,4]},screen:{symbol,name:symbol+" Inc",exchange:"Nasdaq",cik:id,status:"ok",latestClose:100,retrievedAt:meta.generatedAt,returnPercent:1,relativePercentPoints:0.9,reason:null},...extra};
}
/** In-memory R2 with etags, for the snapshot and the industry file together. */
function memoryBucket(initial:Record<string,{bytes:Uint8Array;metadata?:Record<string,string>}>={}){
 const store=new Map(Object.entries(initial).map(([k,v],i)=>[k,{...v,etag:"e"+i}]));let n=100;
 const head=(k:string)=>{const v=store.get(k);return v?{etag:v.etag,size:v.bytes.length,customMetadata:v.metadata??{}}:null;};
 const bucket:SnapshotBucket={head:vi.fn(async(k:string)=>head(k)),get:vi.fn(async(k:string,opts:{range:{offset:number;length:number};onlyIf:{etagMatches:string}})=>{const v=store.get(k);if(!v||v.etag!==opts.onlyIf.etagMatches)return null;const slice=v.bytes.subarray(opts.range.offset,opts.range.offset+opts.range.length);return {...head(k)!,arrayBuffer:async()=>Uint8Array.from(slice).buffer};}),put:vi.fn(async(k:string,body:Uint8Array,opts:{customMetadata?:Record<string,string>;onlyIf:{etagMatches?:string;etagDoesNotMatch?:string}})=>{const v=store.get(k);if("etagMatches" in opts.onlyIf&&opts.onlyIf.etagMatches!==v?.etag)return null;if(opts.onlyIf.etagDoesNotMatch==="*"&&v)return null;store.set(k,{bytes:new Uint8Array(body),metadata:opts.customMetadata,etag:"e"+n++});return head(k);})} as unknown as SnapshotBucket;
 return {bucket,store};
}
const secRecord=(sic:string,sicDescription:string)=>new Response(JSON.stringify({cik:"1",sic,sicDescription,filings:{recent:{}}}),{status:200,headers:{"content-type":"application/json"}});

describe("SEC industry codes",()=>{
 it("reads only a real four-digit code and a short description",()=>{
  expect(parseIndustry({sic:"3572",sicDescription:"  Computer   Storage Devices "})).toEqual({sic:"3572",description:"Computer Storage Devices"});
  for(const bad of [null,{},{sic:"",sicDescription:"x"},{sic:"0000",sicDescription:"x"},{sic:"357",sicDescription:"x"},{sic:3572,sicDescription:"x"},{sic:"3572",sicDescription:""},{sic:"3572",sicDescription:"x".repeat(121)}])expect(parseIndustry(bad)).toBeNull();
 });
 it("looks up the busiest companies first, skips ETFs and recent checks, and rechecks old ones",()=>{
  const rows=[row("SMALL",10,cik(3)),row("BIG",1000,cik(1)),row("ETF",5000,cik(9),{etf:true}),row("NOCIK",900,""),row("MID",500,cik(2)),row("DUP",400,cik(1))];
  expect(industryCandidates(rows,null,now)).toEqual([cik(1),cik(2),cik(3)]);
  const file:IndustryFile={version:1,updatedAt:"",industriesVersion:1,byCik:{
   [cik(1)]:{sic:"3572",description:"Computer Storage Devices",checkedAt:"2026-12-01T00:00:00Z"},
   [cik(2)]:{sic:null,description:null,checkedAt:"2026-11-01T00:00:00Z"},
   [cik(3)]:{sic:"3674",description:"Semiconductors",checkedAt:"2026-01-01T00:00:00Z"}}};
  // BIG was just checked; MID had no code a month ago (recheck after 14 days); SMALL is about a year old.
  expect(industryCandidates(rows,file,now)).toEqual([cik(2),cik(3)]);
 });
 it("copies known codes onto rows and returns the same rows when nothing changed",()=>{
  const rows=[row("SNDK",1,cik(1)),row("WDC",1,cik(2),{industry:{sic:"9999",description:"Old"}}),row("NONE",1,cik(3))];
  const file:IndustryFile={version:1,updatedAt:"",industriesVersion:1,byCik:{[cik(1)]:{sic:"3572",description:"Computer Storage Devices",checkedAt:""},[cik(2)]:{sic:null,description:null,checkedAt:""}}};
  const first=attachIndustryRows(rows,file);
  expect(first.changed).toBe(2);
  expect(first.rows.map(r=>r.industry)).toEqual([{sic:"3572",description:"Computer Storage Devices"},undefined,undefined]);
  expect(attachIndustryRows(first.rows,file)).toEqual({rows:first.rows,changed:0});
 });
 it("asks SEC one company at a time within the budget, waits a second between requests, and remembers missing records",async()=>{
  const {bucket}=memoryBucket();
  const rows=[row("A",40,cik(1)),row("B",30,cik(2)),row("C",20,cik(3)),row("D",10,cik(4))];
  const urls:string[]=[];
  const fetcher=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{urls.push(String(url));expect(init?.redirect).toBe("manual");expect(new Headers(init?.headers).get("User-Agent")).toBe(env.SEC_USER_AGENT);return String(url).includes(cik(2))?new Response("",{status:404}):secRecord("3572","Computer Storage Devices");}) as unknown as typeof fetch;
  const wait=vi.fn(async()=>{});
  expect(await fillIndustries(env,bucket,rows,session,now,fetcher,wait,3)).toEqual({requests:3,added:3,remaining:1,industriesVersion:1});
  expect(urls).toEqual([1,2,3].map(n=>"https://data.sec.gov/submissions/CIK"+cik(n)+".json"));
  expect(wait).toHaveBeenCalledTimes(2);expect(wait).toHaveBeenCalledWith(1000);
  const stored=(await readIndustries(bucket))!.file;
  expect(stored.byCik[cik(2)]).toEqual({sic:null,description:null,checkedAt:now.toISOString()});
  expect(stored.idleSession).toBeUndefined();
  // The last one finishes the list: the session is marked done and no further request is made.
  expect(await fillIndustries(env,bucket,rows,session,now,fetcher,wait,3)).toMatchObject({requests:1,remaining:0});
  expect((await readIndustries(bucket))!.file.idleSession).toBe(session);
  expect(await fillIndustries(env,bucket,rows,session,now,fetcher,wait,3)).toMatchObject({requests:0});
  expect(fetcher).toHaveBeenCalledTimes(4);
 });
 it("stops at the first SEC failure without retrying or marking the session done",async()=>{
  const {bucket}=memoryBucket();
  const rows=[row("A",40,cik(1)),row("B",30,cik(2)),row("C",20,cik(3))];
  const fetcher=vi.fn(async(url:RequestInfo|URL)=>String(url).includes(cik(2))?new Response("busy",{status:503}):secRecord("3572","Computer Storage Devices")) as unknown as typeof fetch;
  expect(await fillIndustries(env,bucket,rows,session,now,fetcher,async()=>{},10)).toEqual({requests:2,added:1,remaining:2,industriesVersion:1});
  expect(fetcher).toHaveBeenCalledTimes(2);
  const stored=(await readIndustries(bucket))!.file;
  expect(Object.keys(stored.byCik)).toEqual([cik(1)]);expect(stored.idleSession).toBeUndefined();
 });
 it("refuses to contact SEC without a contactable User-Agent",async()=>{
  const fetcher=vi.fn() as unknown as typeof fetch;
  await expect(fillIndustries({} as Env,memoryBucket().bucket,[row("A",1,cik(1))],session,now,fetcher,async()=>{})).rejects.toThrow("SEC_USER_AGENT");
  expect(fetcher).not.toHaveBeenCalled();
 });
 it("fills the codes and republishes today's snapshot so SanDisk gets storage peers, then idles",async()=>{
  const ids:Record<string,[number,string,string]>={NVDA:[1,"3674","Semiconductors & Related Devices"],AAPL:[2,"3571","Electronic Computers"],MSFT:[3,"7372","Services-Prepackaged Software"],AMD:[4,"3674","Semiconductors & Related Devices"],SNDK:[5,"3572","Computer Storage Devices"],WDC:[6,"3572","Computer Storage Devices"],STX:[7,"3572","Computer Storage Devices"],NTAP:[8,"3572","Computer Storage Devices"],PSTG:[9,"3572","Computer Storage Devices"]};
  const rows=Object.entries(ids).map(([s,[n]],i)=>row(s,900-i*100,cik(n)));
  const encoded=encodeSnapshot(meta,rows);
  const {bucket}=memoryBucket({"market-listings-v1":{bytes:encoded.bytes,metadata:encoded.metadata}});
  expect(await readSnapshot(bucket,new URLSearchParams({peer:"SNDK"}))).toMatchObject({peerBasis:"sector",peers:[{symbol:"NVDA"},{symbol:"AAPL"},{symbol:"MSFT"},{symbol:"AMD"},{symbol:"WDC"},{symbol:"STX"},{symbol:"NTAP"},{symbol:"PSTG"}]});
  const byCik=Object.fromEntries(Object.values(ids).map(([n,sic,d])=>[cik(n),[sic,d]]));
  const fetcher=vi.fn(async(url:RequestInfo|URL)=>{const [sic,d]=byCik[String(url).match(/CIK(\d{10})/)![1]];return secRecord(sic,d);}) as unknown as typeof fetch;
  const result=await refreshIndustries(env,bucket,now,{budget:20,fetcher,wait:async()=>{}});
  expect(result).toMatchObject({requests:9,remaining:0,attached:true,changedRows:9});
  const sandisk=await readSnapshot(bucket,new URLSearchParams({peer:"SNDK"}));
  expect(sandisk).toMatchObject({peerBasis:"industry",peerIndustry:"Computer Storage Devices",rows:[{symbol:"SNDK",industry:{sic:"3572"}}]});
  expect(sandisk&&"peers" in sandisk&&sandisk.peers!.map(p=>p.symbol)).toEqual(["WDC","STX","NTAP","PSTG"]);
  // Next run: nothing left to look up and the rows already carry the codes, so no SEC call and no catalog read.
  const reads=(bucket.get as ReturnType<typeof vi.fn>).mock.calls.length;
  expect(await refreshIndustries(env,bucket,now,{fetcher,wait:async()=>{}})).toMatchObject({requests:0,attached:false});
  expect(fetcher).toHaveBeenCalledTimes(9);
  expect((bucket.get as ReturnType<typeof vi.fn>).mock.calls.length-reads).toBe(1);
 });
});
