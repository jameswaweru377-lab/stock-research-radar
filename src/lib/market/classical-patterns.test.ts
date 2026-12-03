import { describe, it, expect } from "vitest";
import { detectPatterns, analyzePatternTimeframes, patternHorizonReturns } from "./classical-patterns";
import type {MomentumBar} from "./momentum-engine";
const start=Date.parse("2026-12-03T14:30:00Z");
const bar=(i:number,o:number,h:number,l:number,c:number,v=1000):MomentumBar=>({timestamp:new Date(start+i*60000).toISOString(),open:o,high:h,low:l,close:c,volume:v});
const series=(closes:number[])=>closes.map((c,i)=>bar(i,c-.1,c+.2,c-.2,c));
const names=(bars:MomentumBar[])=>detectPatterns(bars,1).map(p=>p.id);
const down=series([14,13.5,13,12.5,12,11.5]);
const up=series([6,6.5,7,7.5,8,8.5]);
describe("closed chart pattern rules",()=>{
 it("recognizes a long down candle, a small star, then substantial bullish penetration",()=>{
  expect(names([...down,bar(6,11.5,11.6,9.8,10),bar(7,9.9,10,9.6,9.95),bar(8,10,11.4,9.9,11.3)])).toContain("morning-star");
 });
 it("recognizes an opposite evening star",()=>{
  expect(names([...up,bar(6,8.5,10.2,8.4,10),bar(7,10.1,10.4,10.05,10.15),bar(8,10,10.1,8.6,8.7)])).toContain("evening-star");
 });
 it("requires a trend before wick-rejection patterns, and distinguishes neutral doji",()=>{
  expect(names([...down,bar(6,10.85,11.2,9.5,11.1)])).toContain("hammer");
  expect(names([...up,bar(6,9.2,10.5,8.9,8.95)])).toContain("shooting-star");
  const doji=detectPatterns([...down,bar(6,11,11.5,10.5,11)],1);
  expect(doji).toContainEqual(expect.objectContaining({id:"doji",direction:"neutral"}));
  expect(doji.map(p=>p.id)).not.toContain("hammer");
 });
 it("requires opposite colors and full real-body engulfing",()=>{
  expect(names([...down,bar(6,11.3,11.4,10.7,10.8),bar(7,10.7,11.8,10.6,11.6)])).toContain("bullish-engulfing");
  expect(names([...up,bar(6,8.7,9.4,8.6,9.3),bar(7,9.4,9.5,8.2,8.4)])).toContain("bearish-engulfing");
  expect(names([...down,bar(6,11.3,11.4,10.7,10.8),bar(7,11,12,10.9,11.9)])).not.toContain("bullish-engulfing");
 });
 it("confirms double bottoms only when price closes beyond the intervening neckline",()=>{
  const a=series([13,12,11,10,9,10,11,12,11,10,9.05,10,11,11.5]);
  expect(names([...a,bar(14,11.5,12.8,11.3,11.9)])).not.toContain("double-bottom");
  expect(names([...a,bar(14,11.5,13,11.3,12.9)])).toContain("double-bottom");
 });
 it("recognizes double tops and head-and-shoulders with a crossed neckline",()=>{
  expect(names(series([7,8,9,10,11,10,9,8,9,10,10.95,10,9,8.5,7.6]))).toContain("double-top");
  expect(names(series([7,8,9,10,11,10,9,8,9,11,13,11,9,8.05,9,10,10.9,10,9,8.5,7.5]))).toContain("head-and-shoulders");
  expect(names(series([14,13,12,11,10,11,12,13,12,10,8,10,12,12.95,12,11,10.1,11,12,12.5,13.5]))).toContain("inverse-head-and-shoulders");
 });
 it("detects a bull flag and bear flag only after a corrective range is broken",()=>{
  const bull=series([10,10.2,10.4,11.3,12.3,13.5,14.4,14,13.9,13.7,13.5,13.4]);
  expect(names(bull)).not.toContain("bull-flag");
  expect(names([...bull,bar(12,13.5,14.9,13.4,14.8,2000)])).toContain("bull-flag");
  const bear=series([15,14.8,14.6,13.7,12.7,11.5,10.6,11,11.1,11.3,11.5,11.6]);
  expect(names([...bear,bar(12,11.5,11.6,10.1,10.2,2000)])).toContain("bear-flag");
 });
 it("rejects duplicate, gapped, malformed and unfinished candles",()=>{
  expect(names([...down,bar(8,10.85,11.2,9.5,11.1)])).toEqual([]);
  expect(names([...down,bar(5,10.85,11.2,9.5,11.1)])).toEqual([]);
  expect(names([...down,bar(6,10.9,10.8,9.5,11.05)])).toEqual([]);
  const data=[...down,bar(6,10.85,11.2,9.5,11.1)];
  expect(analyzePatternTimeframes(data,start,start+6*60000).patterns.some(p=>p.id==="hammer")).toBe(false);
 });
 it("uses distinct timestamps, complete aligned five-minute candles and no fake returns",()=>{
  const data=series(Array.from({length:71},(_,i)=>10+i*.01));
  const result=analyzePatternTimeframes(data,start,start+70*60000);
  expect(result.closedAt).toBe(new Date(start+70*60000).toISOString());
  expect(result.horizons.return60m).toBeCloseTo(10.69/10.09-1);
  expect(result.frames.find(f=>f.minutes===5)?.closedBars).toBe(14);
  expect(patternHorizonReturns(data.slice(0,8)).return15m).toBeNull();
 });
});
