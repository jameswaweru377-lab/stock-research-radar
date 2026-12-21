import {describe,expect,it} from "vitest";
import {gzipSync} from "node:zlib";
import {loadBars,loadIndex,pageSymbols,storeSource,PAGE_SIZE,type HistoryBucket,type HistoryIndex} from "./history-r2";
const rows=[["2011-01-03",1,2,1,2],["2011-01-04",2,3,2,3]];
const syms=Array.from({length:30},(_,i)=>"S"+String(i).padStart(2,"0"));
const index:HistoryIndex={symbols:Object.fromEntries(syms.map((s,i)=>[s,{chunk:i<15?"chunk-01.json.gz":"chunk-02.json.gz",first:"2011-01-03",last:"2011-01-04",rows:2}]))};
const files:Record<string,Buffer>={
 "history/v1/index.json":Buffer.from(JSON.stringify(index)),
 "history/v1/chunk-01.json.gz":gzipSync(JSON.stringify({bars:Object.fromEntries(syms.slice(0,15).map(s=>[s,rows]))})),
 "history/v1/chunk-02.json.gz":gzipSync(JSON.stringify({bars:Object.fromEntries(syms.slice(15).map(s=>[s,rows]))})),
};
const bucket:HistoryBucket={get:async k=>files[k]?{arrayBuffer:async()=>files[k].buffer.slice(files[k].byteOffset,files[k].byteOffset+files[k].byteLength) as ArrayBuffer}:null};
describe("history R2 reader",()=>{
 it("reads the index and only the chunk that holds the symbol",async()=>{
  const idx=await loadIndex(bucket);
  expect(Object.keys(await loadBars(bucket,idx,["S02","S20"]))).toEqual(["S02","S20"]);
  expect(await loadBars(bucket,idx,["NOPE"])).toEqual({});
 });
 it("throws when a file is missing so callers can fall back",async()=>{
  await expect(loadIndex({get:async()=>null})).rejects.toThrow("missing");
 });
 it("pages the symbols 25 at a time in order",()=>{
  expect(PAGE_SIZE).toBe(25);
  const p0=pageSymbols(index,0),p1=pageSymbols(index,1);
  expect([p0.pages,p0.total,p0.symbols.length,p1.symbols.length]).toEqual([2,30,25,5]);
  expect(p1.symbols[0]).toBe("S25");
 });
 it("describes where the stored prices came from, and says so when that was never recorded",()=>{
  const p={source:"Stooq U.S. daily (personal use only)",downloaded:"2026-12-18",sourceSha256:"a".repeat(64),builtAt:"2026-12-19T00:00:00Z",adjustment:"split- and dividend-adjusted by Stooq"};
  expect(storeSource({...index,provenance:p})).toBe("Stooq U.S. daily (personal use only), downloaded 2026-12-18, file SHA-256 aaaaaaaaaaaa; split- and dividend-adjusted by Stooq");
  expect(storeSource(index)).toContain("not recorded");
  expect(storeSource({...index,provenance:{...p,sourceSha256:"short"}})).toContain("not recorded");
 });
});
