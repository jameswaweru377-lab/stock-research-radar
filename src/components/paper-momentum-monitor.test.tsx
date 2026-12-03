import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PaperMoverRows, PaperSignalHistory, recordPaperTransitions } from "./paper-momentum-monitor";
import type { PaperObservation, PaperReading } from "../lib/market/momentum-paper-engine";
const now=Date.parse("2026-12-03T15:00:10Z");
const row:PaperObservation={symbol:"TEST",name:"Test equity",rank:1,dailyChangePct:12.3,sessionDate:"2026-12-03",trade:{price:10.1,at:"2026-12-03T15:00:09Z"},quote:{bid:10.09,ask:10.11,at:"2026-12-03T15:00:09Z"},features:null,reason:null};
const reading:PaperReading={symbol:"TEST",sessionDate:"2026-12-03",action:"STRONG BUY",reason:"Closed bullish setup",changedAt:now,asOf:row.trade!.at,ticks:[],candidate:null,candidateCount:0,candidateAt:null,paperEntry:null,return10s:.01,spreadBps:20};
describe("paper signal rows",()=>{
 it("shows a clear paper action, reason, price age and current ranked return",()=>{
  const html=renderToStaticMarkup(<PaperMoverRows rows={[row]} readings={{TEST:reading}} now={now}/>);
  expect(html).toContain("STRONG BUY");expect(html).toContain("Paper");expect(html).toContain("Closed bullish setup");expect(html).toContain("+12.30%");expect(html).toContain("1s");
 });
 it("shows WAIT and never substitutes the ranked price for missing live trade data",()=>{
  const html=renderToStaticMarkup(<PaperMoverRows rows={[{...row,trade:null,reason:"IEX data unavailable"}]} readings={{}} now={now}/>);
  expect(html).toContain("WAIT");expect(html).toContain("IEX data unavailable");expect(html).not.toContain("$10.10");
 });
});

describe("paper signal transition history",()=>{
 it("records changes once, includes a WAIT transition, and reports when a tracked setup leaves the ranking",()=>{
  const first=recordPaperTransitions([],{}, {TEST:reading},now,"ready");
  expect(first).toHaveLength(1);
  expect(first[0].action).toBe("STRONG BUY");
  expect(recordPaperTransitions(first,{TEST:reading},{TEST:reading},now+1000,"ready")).toEqual(first);
  const wait={...reading,action:"WAIT" as const,reason:"Stale quote",changedAt:now+2000};
  const second=recordPaperTransitions(first,{TEST:reading},{TEST:wait},now+2000,"ready");
  expect(second[0].action).toBe("WAIT");
  const third=recordPaperTransitions(second,{TEST:reading},{},now+3000,"ready");
  expect(third[0].action).toBe("UNTRACKED");
  expect(third[0].reason).toMatch(/ranking/i);
 });
 it("bounds memory, ignores initial WAIT and distinguishes a paused feed",()=>{
  const first=recordPaperTransitions([],{}, {TEST:{...reading,action:"WAIT"}},now,"ready");
  expect(first).toEqual([]);
  const events=Array.from({length:50},(_,i)=>({symbol:"TEST",action:"BUY" as const,at:now-i,reason:"previous"}));
  const history=recordPaperTransitions(events,{TEST:reading},{},now+1000,"unavailable");
  expect(history).toHaveLength(30);
  expect(history[0].action).toBe("UNTRACKED");
  expect(history[0].reason).toMatch(/paused/i);
 });
 it("shows a timestamped history as research only, not current signals",()=>{
  const html=renderToStaticMarkup(<PaperSignalHistory history={[{symbol:"TEST",action:"SELL",reason:"Bearish setup",at:now}]}/>);
  expect(html).toContain("Recent paper signal changes");
  expect(html).toContain("SELL");
  expect(html).toContain("Bearish setup");
  expect(html).toContain("UTC");
  expect(html).toContain("not current signals");
 });
});
