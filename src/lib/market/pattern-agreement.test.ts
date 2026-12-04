import {describe,it,expect} from "vitest";
import {classifyPatternAgreement} from "./pattern-agreement";
import type {PatternContext,PatternEvidence} from "./classical-patterns";
const now=Date.parse("2026-12-03T15:05:00Z");
const at=(delta=0)=>new Date(now+delta*60000).toISOString();
const hit=(id:PatternEvidence["id"],direction:PatternEvidence["direction"],minutes=1,delta=0):PatternEvidence=>({id,direction,minutes,closedAt:at(delta),level:10});
const context=(patterns:PatternEvidence[],delta=0):PatternContext=>({version:"classical-patterns-v2",patterns,closedAt:at(delta),frames:[],horizons:{return5m:null,return15m:null,return60m:null}});
describe("causal pattern agreement",()=>{
 it("does not count two correlated candlestick patterns on the same frame as independent confirmations",()=>{
  const r=classifyPatternAgreement(context([hit("morning-star","bullish"),hit("bullish-engulfing","bullish")]),now);
  expect(r.direction).toBe("bullish");expect(r.patternCount).toBe(2);
  expect(r.crossFamily).toBe(false);expect(r.crossTimeframe).toBe(false);
 });
 it("recognizes agreement across distinct pattern families",()=>{
  const r=classifyPatternAgreement(context([hit("hammer","bullish"),hit("falling-wedge","bullish")]),now);
  expect(r.direction).toBe("bullish");expect(r.crossFamily).toBe(true);
  expect(r.crossTimeframe).toBe(false);
 });
 it("recognizes agreement between a new minute pattern and a recent five-minute close",()=>{
  const r=classifyPatternAgreement(context([hit("hammer","bullish"),hit("morning-star","bullish",5,-2)]),now);
  expect(r.direction).toBe("bullish");expect(r.crossTimeframe).toBe(true);
 });
 it("keeps conflicting directions unresolved and ignores a neutral doji",()=>{
  const r=classifyPatternAgreement(context([hit("hammer","bullish"),hit("rising-wedge","bearish",5,-1),hit("doji","neutral")]),now);
  expect(r.direction).toBe("conflict");expect(r.crossFamily).toBe(false);expect(r.crossTimeframe).toBe(false);
  expect(r.freshDirections).toEqual(["bullish"]);
  expect(classifyPatternAgreement(context([hit("doji","neutral")]),now).direction).toBe("neutral");
 });
 it("rejects stale and future evidence and never creates an alert from an old five-minute pattern alone",()=>{
  const r=classifyPatternAgreement(context([hit("hammer","bullish",1,1),hit("bull-flag","bullish",5,-5),hit("shooting-star","bearish",1,-1)]),now);
  expect(r.direction).toBe("neutral");expect(r.freshDirections).toEqual([]);
  const old=classifyPatternAgreement(context([hit("bull-flag","bullish",5,-2)]),now);
  expect(old.direction).toBe("bullish");expect(old.freshDirections).toEqual([]);
  expect(classifyPatternAgreement(context([hit("hammer","bullish")],-3),now).direction).toBe("unavailable");
 });
 it("counts duplicate pattern identifiers only once",()=>{
  const r=classifyPatternAgreement(context([hit("hammer","bullish"),hit("hammer","bullish")]),now);
  expect(r.patternCount).toBe(1);
 });
});
