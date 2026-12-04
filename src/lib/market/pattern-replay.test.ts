import {describe,it,expect} from "vitest";
import {forwardMark,summarizeMarks,replayPatternSession,replayPatternAgreementSession,summarizeAgreementMarks} from "./pattern-replay";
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


describe("combined pattern replay",()=>{
 const compression=():MomentumBar[]=>{
  const a=Array.from({length:21},(_,i)=>{
   const top=12,bottom=8+.12*i,mid=(top+bottom)/2;
   return {timestamp:new Date(start+i*M).toISOString(),open:mid-.06,high:[3,9,15].includes(i)?top:mid+.2,low:[6,12,18].includes(i)?bottom:mid-.2,close:mid+.06,volume:1000};
  });
  return [...a,{timestamp:new Date(start+21*M).toISOString(),open:a.at(-1)!.close,high:12.6,low:a.at(-1)!.close-.1,close:12.5,volume:2000}];
 };
 it("marks a confirmed pattern and a same-close named strategy only at the next reference open",()=>{
  const a=compression(),ref=bars(120);
  const result=replayPatternAgreementSession(a,ref,[],start,start+90*M);
  const named=result.find(r=>r.rule==="pattern-and-strategy"&&r.direction==="bullish");
  expect(named?.closedAt).toBe(new Date(start+22*M).toISOString());
  expect(named?.marks[0]).toBeCloseTo(12.7/12.2-1);
  expect(result.some(r=>r.rule==="any-pattern"&&r.direction==="bullish")).toBe(true);
 });
 it("does not use future confirmation candles or duplicate any candidate within one session",()=>{
  const a=compression(),ref=bars(120),cut=start+21*M;
  const result=replayPatternAgreementSession(a,ref,[],start,cut);
  expect(result.every(r=>Date.parse(r.closedAt)<=cut)).toBe(true);
  expect(result.some(r=>r.rule==="pattern-and-strategy"&&r.direction==="bullish")).toBe(false);
  const all=replayPatternAgreementSession(a,ref,[],start,start+90*M);
  expect(new Set(all.map(r=>r.rule+":"+r.direction)).size).toBe(all.length);
 });
 it("distinguishes direction matches from returns exceeding the illustrative 20 bps allowance",()=>{
  const r=summarizeAgreementMarks([{direction:"bullish",mark:.001},{direction:"bearish",mark:-.003},{direction:"bullish",mark:0},{direction:"bearish",mark:null}]);
  expect(r).toMatchObject({measured:3,matched:2,afterCostMatched:1,missing:1});
 });
});
