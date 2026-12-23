import {describe,expect,it} from "vitest";
import * as metrics from "../../src/lib/studio/market-table-metrics";
const {trendAnchors,priceTrendReturns}=metrics as unknown as {trendAnchors:(session:string)=>Record<string,string>|null;priceTrendReturns:(saved:number,latest:number,anchors:Record<string,number|null>)=>Record<string,number|null>|null};
describe("screener trend evidence",()=>{
 it("uses five trading sessions, two calendar weeks and clamped calendar-month/year boundaries",()=>{
  expect(trendAnchors("2026-12-22")).toEqual({fiveDay:"2026-12-15",fortnight:"2026-12-08",halfYear:"2026-06-22",yearReturn:"2025-12-22",twoYear:"2024-12-20"});
  expect(trendAnchors("2026-08-31")?.halfYear).toBe("2026-02-27");
 });
 it("computes signed split-adjusted price returns, never fills absent or invalid anchors or mismatched latest basis",()=>{
  expect(priceTrendReturns(100,100,{fiveDay:80,fortnight:125,halfYear:null,yearReturn:0,twoYear:50})).toEqual({fiveDay:25,fortnight:expect.closeTo(-20),halfYear:null,yearReturn:null,twoYear:100});
  expect(priceTrendReturns(100,50,{fiveDay:40,fortnight:40,halfYear:40,yearReturn:40,twoYear:40})).toBeNull();
 });
});
