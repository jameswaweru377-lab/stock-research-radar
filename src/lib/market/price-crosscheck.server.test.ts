import {describe,expect,it,vi} from "vitest";
vi.mock("../studio/score-archive-r2",()=>({archiveBucket:()=>undefined}));
vi.mock("../studio/finnhub-evidence-server",()=>({fetchFinnhubCategory:vi.fn(),finnhubEvidenceEnabled:()=>false}));
vi.mock("./listing-snapshot.server",()=>({readListingPage:vi.fn()}));
import {priceCheckKey,runPriceCrossCheck} from "./price-crosscheck.server";
import {crossCheckSymbols} from "./price-crosscheck";

// Monday 2026-12-07 15:00 UTC is 10:00 in New York: market open, last completed session Friday 2026-12-04.
const open=new Date("2026-12-07T15:00:00Z"),closed=new Date("2026-12-06T15:00:00Z");
function memoryBucket(){
 const store=new Map<string,string>();
 return {store,get:vi.fn(async(k:string)=>store.has(k)?{text:async()=>store.get(k)!}:null),put:vi.fn(async(k:string,v:string)=>{store.set(k,v);})};
}
const agree=async()=>({previousClose:100,asOf:open.toISOString()});

describe("runPriceCrossCheck",()=>{
 it("requests nothing when Finnhub evidence is off",async()=>{
  const readQuote=vi.fn(agree);
  expect(await runPriceCrossCheck({now:open,enabled:false,bucket:memoryBucket(),readClose:async()=>100,readQuote})).toEqual({state:"off",mismatches:[]});
  expect(readQuote).not.toHaveBeenCalled();
 });
 it("waits while the market is closed instead of spending quota on a quote that cannot be compared",async()=>{
  const readQuote=vi.fn(agree),bucket=memoryBucket();
  expect((await runPriceCrossCheck({now:closed,enabled:true,bucket,readClose:async()=>100,readQuote})).state).toBe("waiting");
  expect(readQuote).not.toHaveBeenCalled();expect(bucket.put).not.toHaveBeenCalled();
 });
 it("checks each symbol once per session and reuses the saved result",async()=>{
  const readQuote=vi.fn(agree),bucket=memoryBucket();
  const first=await runPriceCrossCheck({now:open,enabled:true,bucket,readClose:async()=>100,readQuote});
  expect(first).toEqual({state:"checked",mismatches:[]});
  expect(readQuote).toHaveBeenCalledTimes(crossCheckSymbols.length);
  expect(JSON.parse(bucket.store.get(priceCheckKey)!).session).toBe("2026-12-04");
  await runPriceCrossCheck({now:new Date(open.valueOf()+3*3600_000),enabled:true,bucket,readClose:async()=>100,readQuote});
  expect(readQuote).toHaveBeenCalledTimes(crossCheckSymbols.length);
 });
 it("retries only the symbols that could not be checked",async()=>{
  const bucket=memoryBucket();
  await runPriceCrossCheck({now:open,enabled:true,bucket,readClose:async()=>100,readQuote:async s=>s==="AAPL"?null:agree()});
  const readQuote=vi.fn(agree);
  await runPriceCrossCheck({now:new Date(open.valueOf()+3600_000),enabled:true,bucket,readClose:async()=>100,readQuote});
  expect(readQuote.mock.calls).toEqual([["AAPL"]]);
 });
 it("reports a disagreement and survives a failing read",async()=>{
  const r=await runPriceCrossCheck({now:open,enabled:true,bucket:memoryBucket(),
   readClose:async s=>{if(s==="MSFT")throw Error("down");return 100;},
   readQuote:async s=>({previousClose:s==="NVDA"?10:100,asOf:open.toISOString()})});
  expect(r.state).toBe("checked");expect(r.mismatches.map(m=>m.symbol)).toEqual(["NVDA"]);
 });
 it("ignores a saved file from an earlier session",async()=>{
  const bucket=memoryBucket();
  bucket.store.set(priceCheckKey,JSON.stringify({version:1,session:"2026-12-03",checkedAt:"2026-12-04T15:00:00Z",source:"Finnhub quote previous close",checks:crossCheckSymbols.map(symbol=>({symbol,status:"mismatch"}))}));
  const r=await runPriceCrossCheck({now:open,enabled:true,bucket,readClose:async()=>100,readQuote:agree});
  expect(r.mismatches).toEqual([]);
 });
});
