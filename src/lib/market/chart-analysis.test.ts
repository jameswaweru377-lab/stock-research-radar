import {describe,it,expect} from "vitest";
import {analyzeChart} from "./chart-analysis";
import type {ChartBar} from "./chart-intervals";
describe("per-chart technical analysis",()=>{
 it("returns insufficient data instead of manufacturing a setup",()=>{
  expect(analyzeChart([])).toMatchObject({label:"WAIT",confidence:"insufficient",score:null});
 });
 it("uses completed bars and excludes the newest potentially forming candle",()=>{
  const bars:ChartBar[]=Array.from({length:42},(_,i)=>({timestamp:new Date(Date.UTC(2026,11,1,14,i)).toISOString(),open:100+i*.1,high:100+i*.1+.2,low:100+i*.1-.1,close:100+i*.1+.15,volume:100+i}));
  const result=analyzeChart(bars);
  expect(result.asOf).toBe(bars.at(-2)?.timestamp);
  expect(result.indicators.ema9).not.toBeNull();
  expect(result.indicators.ema20).not.toBeNull();
  expect(result.indicators.rsi14).not.toBeNull();
 });
 it("does not produce a directional signal from fewer than 25 bars",()=>{
  const bars:ChartBar[]=Array.from({length:20},(_,i)=>({timestamp:new Date(Date.UTC(2026,11,1,14,i)).toISOString(),open:10,high:11,low:9,close:10,volume:100}));
  expect(analyzeChart(bars)).toMatchObject({label:"WAIT",confidence:"insufficient",score:null});
 });
});
