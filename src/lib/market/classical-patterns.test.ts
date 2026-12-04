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


describe("additional classical reversal and continuation patterns",()=>{
 it("identifies Inverted Hammer after a decline, not after an advance",()=>{
  const candle=bar(6,11.1,12.5,11,11.35);
  expect(names([...down,candle])).toContain("inverted-hammer");
  expect(names([...up,candle])).not.toContain("inverted-hammer");
 });
 it("identifies Hanging Man after an advance, not after a decline",()=>{
  const candle=bar(6,8.9,9.25,7.5,9.15);
  expect(names([...up,candle])).toContain("hanging-man");
  expect(names([...down,candle])).not.toContain("hanging-man");
 });
 const soldiers=[bar(6,11,11.9,10.9,11.8),bar(7,11.5,12.5,11.4,12.4),bar(8,12.1,13.2,12,13.1)];
 const crows=[bar(6,9,9.1,8.1,8.2),bar(7,8.5,8.6,7.5,7.6),bar(8,7.9,8,6.8,6.9)];
 it("requires three advancing substantial bullish candles with opens inside the previous body",()=>{
  expect(names([...down,...soldiers])).toContain("three-white-soldiers");
  expect(names([...up,...soldiers])).not.toContain("three-white-soldiers");
  expect(names([...down,...soldiers.slice(0,2),bar(8,12.5,13.9,12.4,13.1)])).not.toContain("three-white-soldiers");
 });
 it("requires three declining substantial bearish candles with opens inside the previous body",()=>{
  expect(names([...up,...crows])).toContain("three-black-crows");
  expect(names([...down,...crows])).not.toContain("three-black-crows");
  expect(names([...up,...crows.slice(0,2),bar(8,7.5,7.6,6.8,6.9)])).not.toContain("three-black-crows");
 });
 it("recognizes piercing line only with bullish penetration beyond midpoint but below prior real-body open",()=>{
  const prior=bar(6,11.5,11.6,9.9,10);
  expect(names([...down,prior,bar(7,9.8,11,9.7,10.8)])).toContain("piercing-line");
  expect(names([...down,prior,bar(7,9.8,10.7,9.7,10.6)])).not.toContain("piercing-line");
  expect(names([...down,prior,bar(7,9.8,11.9,9.7,11.8)])).not.toContain("piercing-line");
 });
 it("recognizes dark cloud cover only with bearish penetration beyond midpoint but above prior real-body open",()=>{
  const prior=bar(6,8.5,10.1,8.4,10);
  expect(names([...up,prior,bar(7,10.2,10.3,9.1,9.2)])).toContain("dark-cloud-cover");
  expect(names([...up,prior,bar(7,10.2,10.3,9.4,9.5)])).not.toContain("dark-cloud-cover");
  expect(names([...up,prior,bar(7,10.2,10.3,8.2,8.3)])).not.toContain("dark-cloud-cover");
 });
 it("distinguishes strict and intraday-adapted piercing formations",()=>{
  const prior=bar(6,11.5,11.6,9.9,10);
  const hit=detectPatterns([...down,prior,bar(7,10,11,9.9,10.8)],1).find(p=>p.id==="piercing-line");
  expect(hit?.variant).toBe("intraday-adapted");
 });
 // Three alternating upper/lower touches on converging trendlines, with intervening candles inside.
 const compression=(upperSlope:number,lowerSlope:number,dir:1|-1,volume=2000)=>{
  const candles=Array.from({length:21},(_,i)=>{
   const top=12+upperSlope*i, bottom=8+lowerSlope*i,mid=(top+bottom)/2;
   return bar(i,mid-.06,[3,9,15].includes(i)?top:mid+.2,[6,12,18].includes(i)?bottom:mid-.2,mid+.06);
  });
  const top=12+upperSlope*21,bottom=8+lowerSlope*21,c=dir===1?top+.5:bottom-.5,o=candles.at(-1)!.close;
  return [...candles,bar(21,o,Math.max(o,c)+.1,Math.min(o,c)-.1,c,volume)];
 };
 it("confirms ascending triangle only on an upper close with expanded volume",()=>{
  const a=compression(0,.12,1);
  expect(names(a)).toContain("ascending-triangle");
  expect(names(a.slice(0,-1))).not.toContain("ascending-triangle");
  expect(names(compression(0,.12,1,700))).not.toContain("ascending-triangle");
  expect(names(compression(0,.12,-1))).not.toContain("ascending-triangle");
 });
 it("confirms descending triangle only on a lower close",()=>{
  const a=compression(-.12,0,-1);
  expect(names(a)).toContain("descending-triangle");
  expect(names(a.slice(0,-1))).not.toContain("descending-triangle");
  expect(names(compression(-.12,0,1))).not.toContain("descending-triangle");
 });
 it("confirms a rising wedge only as a converging rising channel breaks down",()=>{
  expect(names(compression(.05,.15,-1))).toContain("rising-wedge");
  expect(names(compression(.05,.15,1))).not.toContain("rising-wedge");
  expect(names(compression(.10,.10,-1))).not.toContain("rising-wedge");
 });
 it("confirms a falling wedge only as a converging falling channel breaks up",()=>{
  expect(names(compression(-.15,-.05,1))).toContain("falling-wedge");
  expect(names(compression(-.15,-.05,-1))).not.toContain("falling-wedge");
  expect(names(compression(-.10,-.10,1))).not.toContain("falling-wedge");
 });
 it("uses only fully closed five-minute patterns, never a partial breakout candle",()=>{
  const a=compression(0,.12,1).map((b,i)=>({...b,timestamp:new Date(start+5*i*60000).toISOString()}));
  const hit=detectPatterns(a,5).find(p=>p.id==="ascending-triangle");
  expect(hit?.minutes).toBe(5);
  expect(hit?.closedAt).toBe(new Date(start+5*a.length*60000).toISOString());
  const minuteBars=a.flatMap((b,i)=>Array.from({length:5},(_,j)=>({...b,timestamp:new Date(start+(i*5+j)*60000).toISOString(),volume:b.volume/5})));
  expect(analyzePatternTimeframes(minuteBars,start,start+(a.length*5-1)*60000).patterns.some(p=>p.id==="ascending-triangle"&&p.minutes===5)).toBe(false);
  expect(analyzePatternTimeframes(minuteBars,start,start+a.length*5*60000).patterns.some(p=>p.id==="ascending-triangle"&&p.minutes===5)).toBe(true);
 });
});
