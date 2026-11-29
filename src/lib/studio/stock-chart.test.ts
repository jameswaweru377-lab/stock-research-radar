import { describe,it,expect } from "vitest";
import { chartSeries, selectChartPeriod, chartReturn, deltaFromReturn, type StockChartPeriod } from "./stock-chart";
import type { PerformanceEvidence } from "./types";
const bars = [
  {date:"2024-12-31",open:95,high:101,low:94,close:100,volume:123},
  {date:"2025-06-27",open:105,high:111,low:104,close:110,volume:250},
  {date:"2025-11-27",open:119,high:121,low:117,close:120,volume:30},
  {date:"2025-11-28",open:120,high:123,low:119,close:122,volume:100},
];
const evidence = {symbol:"ANF",asOf:"2025-11-28",latestClose:122,status:"partial",points:bars.map(({date,close})=>({date,close})),chartBars:bars,yearToDate:22,returns:{"1d":(122/120-1)*100,"1w":null,"1m":null,"3m":null,"6m":null,"1y":null}} as PerformanceEvidence;
describe("stock chart evidence",()=>{
 it("uses genuine validated OHLCV only and never creates candles from closing prices",()=>{
  expect(chartSeries(evidence).candles).toEqual(bars);
  expect(chartSeries({...evidence,chartBars:undefined}).candles).toEqual([]);
  expect(chartSeries({...evidence,chartBars:[...bars.slice(0,-1),{...bars.at(-1)!,high:110}]}).candles).toEqual([]);
  expect(chartSeries({...evidence,chartBars:[...bars.slice(0,-1),{...bars.at(-1)!,close:121}]}).candles).toEqual([]);
 });
 it("does not plot invalid, repeated, future or unavailable closes",()=>{
  expect(chartSeries({...evidence,status:"unavailable"}).points).toEqual([]);
  expect(chartSeries({...evidence,chartBars:undefined,points:[...evidence.points,{date:"2025-11-29",close:100}]}).points).toEqual([]);
  expect(chartSeries({...evidence,chartBars:undefined,points:[...evidence.points,{date:"2025-11-28",close:122}]}).points).toEqual([]);
 });
 it("selects only the two observed completed daily closes for the 1D return",()=>{
  expect(selectChartPeriod(bars,"1d").map(p=>p.date)).toEqual(["2025-11-27","2025-11-28"]);
 });
 it("includes a legitimate prior-year close for YTD and excludes dates beyond the range",()=>{
  expect(selectChartPeriod(bars,"ytd").map(p=>p.date)).toEqual(bars.map(p=>p.date));
  expect(selectChartPeriod(bars,"1m" as StockChartPeriod).map(p=>p.date)).toEqual(["2025-11-27","2025-11-28"]);
 });
 it("withholds returns from unavailable or malformed evidence",()=>{
  expect(chartReturn(evidence,"ytd")).toBe(22);
  expect(chartReturn({...evidence,status:"unavailable"},"ytd")).toBeNull();
  expect(chartReturn({...evidence,latestClose:null},"1d")).toBeNull();
  expect(chartReturn({...evidence,yearToDate:NaN},"ytd")).toBeNull();
 });
 it("computes the signed price delta only from valid close and return",()=>{
  expect(deltaFromReturn(122,(122/120-1)*100)).toBeCloseTo(2);
  expect(deltaFromReturn(100,-100)).toBeNull();
  expect(deltaFromReturn(null,5)).toBeNull();
 });
});
