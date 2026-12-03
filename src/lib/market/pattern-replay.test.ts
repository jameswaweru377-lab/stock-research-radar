import {describe,it,expect} from "vitest";
import {forwardMark,summarizeMarks,replayPatternSession} from "./pattern-replay";
import type {MomentumBar} from "./momentum-engine";
const start=Date.parse("2026-12-02T14:30:00Z"),M=60000;
const bars=(n:number):MomentumBar[]=>Array.from({length:n},(_,i)=>({timestamp:new Date(start+i*M).toISOString(),open:10+i/10,high:10.2+i/10,low:9.8+i/10,close:10.1+i/10,volume:1000}));
describe("causal held-out pattern evaluation",()=>{
 it("marks the next bar open to the requested close, never a partial or missing window",()=>{
  const a=bars(10);
  expect(forwardMark(a,start+M,5)).toBeCloseTo(10.6/10.1-1);
  expect(forwardMark(a.filter((_,i)=>i!==3),start+M,5)).toBeNull();
  expect(forwardMark(a,start+M,15)).toBeNull();
 });
 it("counts directional outcomes, neutral and missing without silently dropping failures",()=>{
  expect(summarizeMarks([{direction:"bullish",mark:.02},{direction:"bearish",mark:-.01},{direction:"bullish",mark:-.01},{direction:"bullish",mark:0},{direction:"bearish",mark:null},{direction:"neutral",mark:.1}])).toMatchObject({total:6,matched:2,opposite:1,flat:1,missing:1,neutral:1});
 });
 it("emits no duplicates from stale candles and no evidence from after the session cutoff",()=>{
  const a=bars(90).map(b=>({...b,close:b.open}));
  const signals=replayPatternSession(a,a,start,start+30*M);
  expect(signals.length).toBeGreaterThan(0);
  expect(signals.every(s=>Date.parse(s.closedAt)<=start+30*M)).toBe(true);
  expect(new Set(signals.map(s=>s.id+":"+s.minutes)).size).toBe(signals.length);
 });
});
