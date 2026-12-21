import {describe,expect,it} from "vitest";
import {createChartStreamFreshness,shouldReadChartSnapshot} from "./chart-stream-freshness";

const now=Date.parse("2026-12-21T15:00:00Z");
function fresh(){
 const stream=createChartStreamFreshness("NVDA");
 stream.record("trade",new Date(now-100).toISOString(),now);
 stream.record("quote",new Date(now-200).toISOString(),now);
 return stream;
}
describe("chart snapshot fallback",()=>{
 it("skips redundant reads only when both stream fields are fresh",()=>{
  expect(shouldReadChartSnapshot({symbol:"NVDA",connection:"live",now,lastSnapshot:now-3000,stream:fresh()})).toBe(false);
 });
 it("keeps the initial and periodic safety snapshots",()=>{
  for(const lastSnapshot of [0,now-15000])expect(shouldReadChartSnapshot({symbol:"NVDA",connection:"live",now,lastSnapshot,stream:fresh()})).toBe(true);
 });
 it("reads when either field is missing, stale, or future dated",()=>{
  for(const field of ["trade","quote"] as const){
   const stream=createChartStreamFreshness("NVDA");
   stream.record(field,new Date(now-100).toISOString(),now);
   for(const invalid of [now-4000,now+1000,NaN]){
    stream.record(field==="trade"?"quote":"trade",Number.isFinite(invalid)?new Date(invalid).toISOString():"invalid",now);
    expect(shouldReadChartSnapshot({symbol:"NVDA",connection:"live",now,lastSnapshot:now-3000,stream})).toBe(true);
   }
  }
  expect(shouldReadChartSnapshot({symbol:"NVDA",connection:"live",now:now+3000,lastSnapshot:now,stream:fresh()})).toBe(true);
 });
 it("never suppresses fallback, reconnect or a new symbol",()=>{
  for(const connection of ["fallback","connecting","paused","extended"])expect(shouldReadChartSnapshot({symbol:"NVDA",connection,now,lastSnapshot:now-3000,stream:fresh()})).toBe(true);
  expect(shouldReadChartSnapshot({symbol:"AMD",connection:"live",now,lastSnapshot:now-3000,stream:fresh()})).toBe(true);
  expect(shouldReadChartSnapshot({symbol:"NVDA",connection:"live",now,lastSnapshot:now-3000,stream:createChartStreamFreshness("NVDA")})).toBe(true);
 });
});
