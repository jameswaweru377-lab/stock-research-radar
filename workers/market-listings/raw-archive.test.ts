import {describe,expect,it,vi} from "vitest";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {createRawArchive,pruneRaw,rawBucket,recordingFetcher,type RawBucket} from "./raw-archive";

// Synthetic payloads only.
function memoryBucket(){
 const store=new Map<string,{body:Uint8Array;meta?:Record<string,string>}>();
 const bucket:RawBucket&{store:typeof store}={store,
  put:vi.fn(async(key:string,body:Uint8Array,o:{customMetadata?:Record<string,string>})=>{store.set(key,{body,meta:o.customMetadata});}),
  list:vi.fn(async({prefix,delimiter,limit=1000}:{prefix:string;delimiter?:string;limit?:number})=>{
   const keys=[...store.keys()].filter(k=>k.startsWith(prefix)).sort();
   if(delimiter){const groups=[...new Set(keys.map(k=>k.slice(prefix.length)).filter(r=>r.includes(delimiter)).map(r=>prefix+r.slice(0,r.indexOf(delimiter)+1)))];return {objects:[],delimitedPrefixes:groups,truncated:false};}
   return {objects:keys.slice(0,limit).map(key=>({key})),truncated:keys.length>limit,cursor:keys.length>limit?"next":undefined};
  }),
  delete:vi.fn(async(keys:string[])=>{for(const k of keys)store.delete(k);}),
 };
 return bucket;
}
const now=new Date("2026-12-21T22:00:00Z");
const sha=(text:string)=>createHash("sha256").update(text).digest("hex");

describe("rawBucket",()=>{
 it("only accepts a bucket that can list and delete",()=>{
  expect(rawBucket(memoryBucket())).not.toBeNull();
  expect(rawBucket({put:async()=>null,head:async()=>null})).toBeNull();
  expect(rawBucket(undefined)).toBeNull();
 });
});

describe("recordingFetcher",()=>{
 const body='{"bars":{"SPY":[{"c":1}]},"next_page_token":null}';
 const upstream=vi.fn(async()=>new Response(body,{status:200,headers:{"content-type":"application/json"}}));
 const keep=(u:URL)=>u.hostname==="data.example.test";

 it("saves the exact bytes with their fingerprint and returns an identical response",async()=>{
  const bucket=memoryBucket(),archive=createRawArchive(bucket,"alpaca-sip-daily","2026-12-21",now);
  const response=await recordingFetcher(upstream,archive,keep)("https://data.example.test/v2/bars?symbols=SPY",{headers:{"APCA-API-KEY-ID":"secret"}});
  expect(await response.text()).toBe(body);
  const saved=bucket.store.get("raw/alpaca-sip-daily/2026-12-21/001.json.gz")!;
  expect(gunzipSync(saved.body).toString()).toBe(body);
  expect(saved.meta).toEqual({sha256:sha(body),url:"https://data.example.test/v2/bars?symbols=SPY",fetchedAt:now.toISOString()});
  expect(JSON.stringify([...bucket.store.values()].map(v=>v.meta))).not.toContain("secret");
 });
 it("passes other hosts and failed responses through untouched",async()=>{
  const bucket=memoryBucket(),archive=createRawArchive(bucket,"alpaca-sip-daily","2026-12-21",now);
  await recordingFetcher(upstream,archive,keep)("https://other.example.test/x");
  await recordingFetcher(async()=>new Response("no",{status:500}),archive,keep)("https://data.example.test/x");
  expect(bucket.store.size).toBe(0);
 });
 it("refuses a body over 32 MiB like the callers' own limits",async()=>{
  const archive=createRawArchive(memoryBucket(),"sec-frames","2026-12-21",now);
  const big=vi.fn(async()=>new Response("x",{headers:{"content-length":String(40*1024*1024)}}));
  await expect(recordingFetcher(big,archive,()=>true)("https://data.example.test/x")).rejects.toThrow("Upstream size limit");
 });
 it("still returns the response when saving fails",async()=>{
  const bucket=memoryBucket();bucket.put=vi.fn(async()=>{throw Error("R2 down");});
  vi.spyOn(console,"error").mockImplementation(()=>{});
  const archive=createRawArchive(bucket,"sec-frames","2026-12-21",now);
  expect(await (await recordingFetcher(upstream,archive,keep)("https://data.example.test/x")).text()).toBe(body);
  expect(archive.entries).toEqual([]);
 });
 it("saves nothing without a usable bucket",async()=>{
  const archive=createRawArchive(null,"sec-frames","2026-12-21",now);
  expect(await (await recordingFetcher(upstream,archive,keep)("https://data.example.test/x")).text()).toBe(body);
  expect(await archive.finish()).toBeNull();
 });
});

describe("manifest and retention",()=>{
 it("lists every saved file with its fingerprint",async()=>{
  const bucket=memoryBucket(),archive=createRawArchive(bucket,"sec-frames","2026-12-21",now);
  await archive.add("https://data.sec.gov/a",new TextEncoder().encode("a"));
  await archive.add("https://data.sec.gov/b",new TextEncoder().encode("bb"));
  const result=await archive.finish();
  expect(result).toMatchObject({prefix:"raw/sec-frames/2026-12-21/",files:2});
  const manifest=JSON.parse(new TextDecoder().decode(bucket.store.get("raw/sec-frames/2026-12-21/manifest.json")!.body));
  expect(manifest.files).toEqual([
   {key:"raw/sec-frames/2026-12-21/001.json.gz",url:"https://data.sec.gov/a",sha256:sha("a"),bytes:1},
   {key:"raw/sec-frames/2026-12-21/002.json.gz",url:"https://data.sec.gov/b",sha256:sha("bb"),bytes:2}]);
 });
 it("deletes only runs older than the feed's retention, within the delete budget",async()=>{
  const bucket=memoryBucket(),put=(k:string)=>bucket.store.set(k,{body:new Uint8Array()});
  for(const run of ["2026-10-01","2026-11-19","2026-11-21","2026-12-20"])for(const f of ["001.json.gz","manifest.json"])put(`raw/alpaca-sip-daily/${run}/${f}`);
  put("raw/sec-frames/2025-01-01/001.json.gz");
  expect(await pruneRaw(bucket,"alpaca-sip-daily",now)).toBe(4);
  expect([...bucket.store.keys()].filter(k=>k.startsWith("raw/alpaca")).map(k=>k.split("/")[2])).toEqual(["2026-11-21","2026-11-21","2026-12-20","2026-12-20"]);
  expect(bucket.store.has("raw/sec-frames/2025-01-01/001.json.gz")).toBe(true);
  put("raw/alpaca-sip-daily/2026-09-01/001.json.gz");put("raw/alpaca-sip-daily/2026-09-01/002.json.gz");
  expect(await pruneRaw(bucket,"alpaca-sip-daily",now,1)).toBe(1);
 });
});
