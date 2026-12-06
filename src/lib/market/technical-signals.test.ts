import {describe,it,expect} from "vitest";
import * as signals from "./technical-signals";
import type {ChartBar} from "./chart-intervals";
const bars:ChartBar[]=Array.from({length:80},(_,i)=>{const close=100+i*.1;return {timestamp:new Date(i*60000).toISOString(),open:close-.02,close,high:close+.04,low:close-.05,volume:100+i};});
describe("balanced early-confirmed research signals",()=>{
 it("maps evidence thresholds while blocking confirmed stages if mandatory gates fail",()=>{
  expect([0,40,55,70,85].map(score=>signals.signalStage(score,true))).toEqual(["none","early","developing","confirmed","strong"]);
  expect(signals.signalStage(95,false)).toBe("developing");
 });
 it("never changes SELL into SHORT or COVER into BUY for an existing position",()=>{
  expect(signals.actionFor("bearish","long")).toBe("SELL");
  expect(signals.actionFor("bearish","flat")).toBe("SHORT");
  expect(signals.actionFor("bullish","short")).toBe("COVER");
  expect(signals.actionFor("bullish","flat")).toBe("BUY");
 });
 it("does not expose action labels before confirmation or when gates fail",()=>{
  for(const stage of ["none","early","developing"] as const)expect(signals.confirmedAction("bullish","flat",stage,true)).toBeNull();
  expect(signals.confirmedAction("bearish","long","confirmed",false)).toBeNull();
  expect(signals.confirmedAction("bearish","long","confirmed",true)).toBe("SELL");
  expect(signals.confirmedAction("bullish","short","strong",true)).toBe("COVER");
 });
 it("uses completed prior sessions only for daily trend context",()=>{
  const closes=Array.from({length:5},(_,i)=>({sessionDate:"2026-11-0"+(i+1),close:10+i}));
  expect(signals.dailyTrendContext([...closes,{sessionDate:"2026-11-06",close:1}],"2026-11-06")).toBe("bullish");
  expect(signals.dailyTrendContext(closes,"2026-11-05")).toBe("unknown");
  expect(signals.dailyTrendContext([...closes,closes[0]],"2026-11-06")).toBe("unknown");
 });
 it("aggregates only complete exact five-minute groups with no future candles",()=>{
  expect(signals.aggregateCompletedMinutes(bars.slice(0,8),5)).toEqual([{timestamp:bars[0].timestamp,open:bars[0].open,high:bars[4].high,low:bars[0].low,close:bars[4].close,volume:510}]);
  expect(signals.aggregateCompletedMinutes(bars.slice(0,5).filter((_,i)=>i!==2),5)).toEqual([]);
 });
 it("withholds confirmed signals when feed and spread are unknown",()=>{
  const result=signals.assessTechnicalSignal({bars,observedAt:new Date(80*60000).toISOString(),position:"flat",feed:"unknown",spreadBps:null,sessionStart:bars[0].timestamp});
  expect(result.gates.passed).toBe(false);
  expect(result.gates.reasons).toContain("Market-data feed unavailable or unknown");
  expect(["none","early","developing"]).toContain(result.stage);
 });
 it("excludes an unfinished minute and exposes reproducible bounded evidence",()=>{
  const options={observedAt:new Date(79*60000+30000).toISOString(),position:"flat" as const,feed:"iex" as const,spreadBps:20,sessionStart:bars[0].timestamp};
  const result=signals.assessTechnicalSignal({bars,...options});
  expect(result.asOf).toBe(bars[78].timestamp);
  expect(result).toEqual(signals.assessTechnicalSignal({bars:bars.slice(0,-1),...options}));
  expect(result.bullishScore).toBeGreaterThanOrEqual(0);
  expect(result.bullishScore).toBeLessThanOrEqual(100);
  expect(result.bearishScore).toBeLessThanOrEqual(100);
 });
});

it("fails closed on malformed timestamps rather than silently dropping them",()=>{
 const malformed=[...bars,{...bars[0],timestamp:"not-a-date"}];
 const result=signals.assessTechnicalSignal({bars:malformed,observedAt:new Date(80*60000).toISOString(),position:"flat",feed:"iex",spreadBps:20,sessionStart:bars[0].timestamp});
 expect(result.stage).toBe("none");
 expect(result.gates.passed).toBe(false);
});
