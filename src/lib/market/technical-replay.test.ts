import {describe,it,expect} from "vitest";
import * as replay from "./technical-replay";
import type {ChartBar} from "./chart-intervals";
const bar=(i:number,open:number,high:number,low:number,close:number):ChartBar=>({timestamp:new Date(i*60000).toISOString(),open,high,low,close,volume:1000});
describe("technical research outcome model",()=>{
 it("enters on the next candle, charges adverse friction and prioritizes stop on ambiguous bars",()=>{
  const bars=[bar(0,100,101,99,100),bar(1,100,104,96,102),bar(2,102,103,101,102)];
  const result=replay.simulateTechnicalOutcome(bars,0,"bullish",97,103,2,6)!;
  expect(result.exitReason).toBe("stop");
  expect(result.entryAt).toBe(bars[1].timestamp);
  expect(result.netReturnPct).toBeLessThan(-3);
 });
 it("returns a conventional short outcome with entry-price denominator",()=>{
  const bars=[bar(0,100,101,99,100),bar(1,100,101,98,99),bar(2,99,99,97,98)];
  expect(replay.simulateTechnicalOutcome(bars,0,"bearish",105,95,2,0)?.netReturnPct).toBe(2);
 });
 it("keeps incomplete or missing future horizons unavailable",()=>{
  const bars=[bar(0,100,101,99,100),bar(2,100,101,99,100)];
  expect(replay.simulateTechnicalOutcome(bars,0,"bullish",95,105,1,0)).toBeNull();
  expect(replay.simulateTechnicalOutcome(bars,0,"bullish",95,105,5,0)).toBeNull();
 });
 it("does not promote a small sample or negative expectancy",()=>{
  expect(replay.qualifiesTechnicalResearch({observations:99,expectancyPct:1,profitFactor:2})).toBe(false);
  expect(replay.qualifiesTechnicalResearch({observations:100,expectancyPct:-1,profitFactor:2})).toBe(false);
  expect(replay.qualifiesTechnicalResearch({observations:100,expectancyPct:1,profitFactor:1.21})).toBe(true);
 });
});
