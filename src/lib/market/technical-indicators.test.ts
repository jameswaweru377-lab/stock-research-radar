import {describe,it,expect} from "vitest";
import * as indicators from "./technical-indicators";
import type {ChartBar} from "./chart-intervals";
const bars=(closes:number[],volumes=closes.map(()=>100)):ChartBar[]=>closes.map((close,i)=>({timestamp:new Date(i*60000).toISOString(),open:close,high:close+.5,low:close-.5,close,volume:volumes[i]}));
describe("research indicator calculations",()=>{
 it("anchors typical-price VWAP without using earlier candles",()=>{
  expect(indicators.anchoredVwap(bars([10,20,30],[100,100,300]),1)).toEqual([null,20,27.5]);
 });
 it("resolves manual and exact session anchors without substituting missing history",()=>{
  const b=bars([10,20,30]);expect(indicators.resolveVwapAnchor(b,"manual",b[1].timestamp)).toBe(1);
  expect(indicators.resolveVwapAnchor(b,"session",null,60000)).toBe(1);
  expect(indicators.resolveVwapAnchor(b,"session",null,30000)).toBe(-1);
 });
 it("requires two closed right-hand pivot candles and excludes forming breakouts",()=>{
  const b=bars([12,11,8,10,11,12]);expect(indicators.resolveVwapAnchor(b,"swing-low")).toBe(2);
  expect(indicators.resolveVwapAnchor(b.slice(0,-1),"swing-low")).toBe(-1);
  const breakout=bars([...Array(20).fill(10),20,21]);expect(indicators.resolveVwapAnchor(breakout,"breakout")).toBe(20);
  expect(indicators.resolveVwapAnchor(breakout.slice(0,-1),"breakout")).toBe(-1);
 });
 it("handles zero volume without inventing VWAP",()=>expect(indicators.anchoredVwap(bars([10,20],[0,0]),0)).toEqual([null,null]));
 it("computes directional movement with a full Wilder warmup",()=>{
  const result=indicators.directionalMovement(bars(Array.from({length:32},(_,i)=>10+i)),14);
  expect(result.adx[26]).toBeNull();expect(result.adx[27]).toBeCloseTo(100);
  expect(result.minusDI.at(-1)).toBe(0);
 });
 it("calculates volume profile with explicit candle approximation",()=>{
  const p=indicators.volumeProfile(bars([10,11,12],[100,1000,100]),3)!;
  expect(p.method).toBe("candle-typical-price");expect(p.poc).toBeCloseTo(11);
  expect(p.valueAreaVolume).toBeGreaterThanOrEqual(840);expect(p.totalVolume).toBe(1200);
 });
 it("computes supertrend without using future bars",()=>{
  const b=bars(Array.from({length:35},(_,i)=>10+i));
  const result=indicators.supertrend(b,10,3);
  expect(result.direction[9]).toBeNull();expect(result.direction.at(-1)).toBe("bullish");
  expect(indicators.supertrend(b.slice(0,25),10,3).line).toEqual(result.line.slice(0,25));
 });
 it("accumulates OBV using the direction of the close",()=>expect(indicators.onBalanceVolume(bars([10,11,10,10],[100,200,300,400]))).toEqual([0,200,-100,-100]));
 it("publishes divergence only after a pivot is confirmed",()=>{
  const b=bars([10,9,10,11,8,10,11]);
  const r=[50,20,50,60,30,50,60];
  const events=indicators.rsiDivergence(b,r,1);
  expect(events).toContainEqual(expect.objectContaining({kind:"regular-bullish",pivotIndex:4,detectedIndex:5}));
  expect(indicators.rsiDivergence(b.slice(0,5),r.slice(0,5),1)).toEqual([]);
 });
 it("detects contraction and release only with a complete bandwidth baseline",()=>{
  const b=bars([...Array.from({length:40},(_,i)=>100+(i%2?5:-5)),...Array(30).fill(100),110]);
  const result=indicators.bollingerSqueeze(b,10,10);
  expect(result[10]).toBeNull();expect(result[69]?.compressed).toBe(true);expect(result[70]?.released).toBe(true);
 });
});

it("reproduces the latest squeeze state from its bounded warmup",()=>{
 const b=bars(Array.from({length:350},(_,i)=>100+Math.sin(i/7)*3+Math.cos(i/13)));
 const a=indicators.bollingerSqueeze(b).at(-1),bounded=indicators.bollingerSqueeze(b.slice(-121)).at(-1);
 expect(bounded?.compressed).toBe(a?.compressed);
 expect(bounded?.released).toBe(a?.released);
 expect(bounded?.direction).toBe(a?.direction);
 expect(bounded?.bandwidth).toBeCloseTo(a!.bandwidth,10);
});
