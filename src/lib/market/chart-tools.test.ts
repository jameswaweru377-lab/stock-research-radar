import {describe,expect,it} from "vitest";
import {chartStudyIndices,sma,ema,rsi,bollinger,macd,heikinAshi,rangeCount,drawingChange,parseDrawings,chartCsv} from "./chart-tools";
import type {ChartBar} from "./chart-intervals";
const bars:ChartBar[]=Array.from({length:60},(_,i)=>({timestamp:new Date(Date.UTC(2026,0,i+1)).toISOString(),open:i+10,high:i+13,low:i+9,close:i+12,volume:i+1}));
describe("chart analytics",()=>{
 it("projects unjoined studies only at an exact completed bar end",()=>{
  const t=(m:number)=>new Date(Date.UTC(2026,11,18,14,30+m)).toISOString();
  const fixed=[{timestamp:t(0)},{timestamp:t(1)},{timestamp:t(2)}];
  const values=sma([10,20,40],2);
  const joined=[{timestamp:t(0),through:t(2)},{timestamp:t(3)}];
  expect(chartStudyIndices(fixed,fixed).map(i=>values[i]??null)).toEqual([null,15,30]);
  expect(chartStudyIndices(fixed,joined).map(i=>values[i]??null)).toEqual([30,null]);
  expect(chartStudyIndices(fixed,[{timestamp:t(0),through:t(3)}])).toEqual([-1]);
  expect(chartStudyIndices([...fixed,fixed[2]],[fixed[2]])).toEqual([-1]);
 });
 it("requires a full indicator warm-up and never manufactures observations",()=>{
  expect(sma([1,2,3,4],3)).toEqual([null,null,2,3]);
  expect(ema([1,2,3,4],3)).toEqual([null,null,2,3]);
  expect(rsi([1,2,3,4],3)).toEqual([null,null,null,100]);
  expect(rsi([4,3,2,1],3).at(-1)).toBe(0);
  expect(rsi([4,4,4,4],3).at(-1)).toBe(50);
 });
 it("computes Bollinger bands and MACD from preceding observations only",()=>{
  const bb=bollinger([1,2,3,4],3);
  expect(bb.middle[2]).toBe(2); expect(bb.upper[2]).toBeCloseTo(2+2*Math.sqrt(2/3));expect(bb.lower[0]).toBeNull();
  const values=bars.map(b=>b.close);const m=macd(values);
  expect(m.line[24]).toBeNull();expect(m.signal[32]).toBeNull();expect(m.signal[33]).not.toBeNull();
  expect(macd(values.slice(0,40)).line).toEqual(m.line.slice(0,40));
 });
 it("derives Heikin-Ashi bars without changing source OHLC",()=>{
  const out=heikinAshi(bars.slice(0,2));expect(out[0].close).toBe((10+13+9+12)/4);expect(out[0].open).toBe(11);
  expect(out[1].open).toBe((out[0].open+out[0].close)/2);expect(bars[0].close).toBe(12);
 });
 it("limits quick ranges to actual available observations",()=>{
  expect(rangeCount(bars,"5D")).toBe(5);expect(rangeCount(bars,"1M")).toBe(28);expect(rangeCount(bars,"1Y")).toBe(60);
  expect(rangeCount([],"1D")).toBe(0);expect(rangeCount(bars,"All")).toBe(60);
 });
});
describe("drawing safety and export",()=>{
 it("keeps measured prices and percentage distinct",()=>{
  expect(drawingChange(100,105)).toEqual({difference:5,percent:5});
  expect(drawingChange(0,100).percent).toBeNull();
 });
 it("validates stored drawing coordinates and rejects unrecognized tools",()=>{
  const a={timestamp:bars[0].timestamp,price:10},b={timestamp:bars[1].timestamp,price:12};
  expect(parseDrawings([{kind:"trend",a,b},{kind:"evil",a,b},{kind:"trend",a:{timestamp:"bad",price:10},b},{kind:"trend",a,b:{...b,price:NaN}}])).toEqual([{kind:"trend",a,b}]);
 });
 it("exports quote midpoint provenance and keeps executed volume distinct",()=>{
  const quoteBar={...bars[0],volume:.0004,quoteUpdates:7};
  expect(chartCsv([quoteBar])).toBe("timestamp,open,high,low,close,trade_volume,quote_updates,price_basis\n"+quoteBar.timestamp+",10,13,9,12,0.0004,7,bid_ask_midpoint");
 });
 it("exports the actual OHLCV observations, not synthetic indicators",()=>{
  expect(chartCsv(bars.slice(0,1))).toBe("timestamp,open,high,low,close,volume\n"+bars[0].timestamp+",10,13,9,12,1");
 });
});

it("persists a bounded literal text annotation without altering existing drawing types",()=>{
 const point={timestamp:"2026-12-04T15:30:00Z",price:12.15};
 const note={kind:"text",a:point,b:point,text:"Session note"};
 expect(parseDrawings([note])).toEqual([note]);
 expect(parseDrawings([{...note,text:"x".repeat(121)}])).toEqual([]);
});

import {fibLevelPrice} from "./chart-tools";
describe("fibonacci retracement levels",()=>{
 it("puts 0% at the end of the move and 61.8% retracement near the start, as TradingView does",()=>{
  expect(fibLevelPrice(100,200,0)).toBe(200);
  expect(fibLevelPrice(100,200,1)).toBe(100);
  expect(fibLevelPrice(100,200,.618)).toBeCloseTo(138.2,6);
  expect(fibLevelPrice(200,100,.382)).toBeCloseTo(138.2,6);
 });
});
