import {describe,it,expect} from "vitest";
import {assessGateEvidence,calibrateRule,measureCalibration,selectCandidate,type CalibrationEvent} from "./strategy-calibration";
const base={rule:"volume-breakout",direction:"bullish" as const,date:"2026-10-26",symbol:"AAPL",closedAt:"2026-10-26T15:00:00Z",marks:[.01,.01,.01],gates:["trend-volume" as const]};
const event=(date:string,n:number,gates:CalibrationEvent["gates"],mark:number|null):CalibrationEvent=>({...base,date,symbol:"S"+n,marks:[mark,mark,mark],gates});
describe("chronological strategy calibration",()=>{
 it("counts missing and flat separately and tests friction-adjusted direction",()=>{
  const events=[event("2026-10-26",1,[],.001),event("2026-10-26",2,[],0),event("2026-10-26",3,[],null),{...event("2026-10-26",4,[],-.01),direction:"bearish" as const}];
  expect(measureCalibration(events,15)).toMatchObject({observed:4,measured:3,matched:2,flat:1,missing:1,afterCostMatched:1});
 });
 it("selects a rule from training and does not reselect on validation or holdout",()=>{
  const training=Array.from({length:100},(_,i)=>event("2026-10-"+String(26+i%5),i,i<50?["trend-volume"]:[],i<45?.02:-.01));
  const validation=Array.from({length:80},(_,i)=>event("2026-11-"+String(9+i%5).padStart(2,"0"),i,i<40?["trend-volume"]:[],i<36?.02:-.01));
  const held=Array.from({length:100},(_,i)=>event("2026-11-"+String(16+i%5),i,i<50?["trend-volume"]:["volume"],i<50?-.01:.02));
  expect(selectCandidate(training)).toBe("trend-volume");
  const result=calibrateRule(training,validation,held);
  expect(result.candidate).toBe("trend-volume");expect(result.status).not.toBe("research-supported");
  expect(result.holdout.candidate?.matched).toBe(0);
 });
 it("requires adequate sample, multiple sessions and retained coverage",()=>{
  const training=Array.from({length:100},(_,i)=>event("2026-10-26",i,i<2?["trend-volume"]:[],i<2?.02:-.01));
  expect(selectCandidate(training)).toBeNull();
 });
 it("gates using only closed feature evidence, not marks or future prices",()=>{
  const f={closedAt:"2026-11-09T15:00:00Z",lastClose:10,atr:.2,ema9:9.9,ema20:9.8,rsi:55,vwap:9.9,volumeRatio:1.8,support:9.7,resistance:10.1,bullish:["volume-breakout","ema-pullback"] as const,bearish:[],warmupBars:40};
  const gates=assessGateEvidence({...f,bullish:[...f.bullish]}, "bullish",[]);
  expect(gates).toEqual(expect.arrayContaining(["trend","volume","trend-volume","multi-family","not-extended"]));
  expect(gates).not.toContain("pattern-agreement");
 });
});
