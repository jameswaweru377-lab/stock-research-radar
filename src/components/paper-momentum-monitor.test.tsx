import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PaperMomentumMonitor, PaperMoverRows, PaperSignalHistory, recordPaperTransitions, createPaperPollScheduler, preserveUnavailableRanking } from "./paper-momentum-monitor";
import type { TopMoverPaperFeed } from "../lib/market/alpaca-paper-momentum.server";
import type { PaperObservation, PaperReading } from "../lib/market/momentum-paper-engine";
const now=Date.parse("2026-12-03T15:00:10Z");
const row:PaperObservation={symbol:"TEST",name:"Test equity",rank:1,dailyChangePct:12.3,sessionDate:"2026-12-03",trade:{price:10.1,at:"2026-12-03T15:00:09Z"},quote:{bid:10.09,ask:10.11,at:"2026-12-03T15:00:09Z"},features:null,reason:null};
const reading:PaperReading={symbol:"TEST",sessionDate:"2026-12-03",action:"STRONG BUY",reason:"Closed bullish setup",changedAt:now,asOf:row.trade!.at,ticks:[],candidate:null,candidateCount:0,candidateAt:null,paperEntry:null,return10s:.01,spreadBps:20};
describe("paper signal rows",()=>{
 it("shows a neutral observation, reason, price age and current ranked return",()=>{
  const html=renderToStaticMarkup(<PaperMoverRows rows={[row]} readings={{TEST:reading}} now={now}/>);
  expect(html).not.toContain("STRONG BUY");expect(html).toContain("BULLISH BIAS");expect(html).toContain("Pattern agreement");expect(html).toContain("Closed bullish setup");expect(html).toContain("+12.30%");expect(html).toContain("1s");
 });
 it("shows an observation and never substitutes the ranked price for missing live trade data",()=>{
  const html=renderToStaticMarkup(<PaperMoverRows rows={[{...row,trade:null,reason:"IEX data unavailable"}]} readings={{}} now={now}/>);
  expect(html).not.toContain(">WAIT<");expect(html).toContain("IEX data unavailable");expect(html).not.toContain("$10.10");
 });
});

it("shows caution separately from WAIT and identifies a blocked reading",()=>{
 const warning={...reading,action:"WAIT" as const,warning:"Weakening momentum",warningAt:now};
 const html=renderToStaticMarkup(<PaperMoverRows rows={[row]} readings={{TEST:warning}} now={now}/>);
 expect(html).toContain("CAUTION");expect(html).not.toContain(">WAIT<");expect(html).toContain("Weakening momentum");
 const blocked=renderToStaticMarkup(<PaperMoverRows rows={[row]} readings={{TEST:{...reading,action:"WAIT",dataUnavailable:true}}} now={now}/>);
 expect(blocked).toContain("Data blocked");
 const recovery=renderToStaticMarkup(<PaperMoverRows rows={[row]} readings={{TEST:{...reading,action:"WAIT",recoveryWatch:"Bullish recovery watch",recoveryWatchAt:now}}} now={now}/>);
 expect(recovery).toContain("RECOVERY WATCH");expect(recovery).toContain("Recovery observed");
});
describe("paper signal transition history",()=>{
 it("records one caution event per warning episode, even across a temporary clear",()=>{
  const caution={...reading,action:"WAIT" as const,warning:"Weakening momentum",warningAt:now};
  const first=recordPaperTransitions([],{}, {TEST:caution},now,"ready");
  expect(first[0].action).toBe("CAUTION");
  const clear={...caution,warning:null};
  expect(recordPaperTransitions(first,{TEST:clear},{TEST:caution},now+1000,"ready")).toEqual(first);
 });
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
  expect(html).toContain("BEARISH BIAS");
  expect(html).toContain("Bearish setup");
  expect(html).toContain("UTC");
  expect(html).toContain("not current signals");
 });
});

describe("paper monitor session recovery",()=>{
 it("schedules the next market open, then resumes two-second polling",()=>{
  vi.useFakeTimers();
  try{
   const load=vi.fn(),poller=createPaperPollScheduler(load,()=>true);
   poller.schedule("closed",600);
   vi.advanceTimersByTime(599_000);expect(load).not.toHaveBeenCalled();
   vi.advanceTimersByTime(1000);expect(load).toHaveBeenCalledTimes(1);
   poller.schedule("ready",2);vi.advanceTimersByTime(2000);expect(load).toHaveBeenCalledTimes(2);
   poller.dispose();
  }finally{vi.useRealTimers();}
 });
 it("does not schedule while the tab is hidden and cancels an outstanding closed-session timer",()=>{
  vi.useFakeTimers();
  try{
   const load=vi.fn();let visible=true;const poller=createPaperPollScheduler(load,()=>visible);
   poller.schedule("closed",600);poller.cancel();visible=false;poller.schedule("closed",10);
   vi.advanceTimersByTime(600_000);expect(load).not.toHaveBeenCalled();poller.dispose();
  }finally{vi.useRealTimers();}
 });
 const feed:TopMoverPaperFeed={status:"ready",feed:"IEX",mode:"sampled-rest",ruleVersion:"v1",checkedAt:new Date(now).toISOString(),
  sessionDate:row.sessionDate,marketState:"regular",rankingAsOf:new Date(now).toISOString(),rows:[row],coverage:{eligible:100,fresh:50},refreshAfterSeconds:2,reason:null};
 it("retains a last verified same-session ranking but strips every live quote and feature after a transient outage",()=>{
  const incoming={...feed,status:"unavailable" as const,rankingAsOf:null,rows:[],reason:"Provider temporarily unavailable."};
  const r=preserveUnavailableRanking(incoming,feed);
  expect(r.rows).toHaveLength(1);expect(r.rows[0]).toMatchObject({symbol:"TEST",trade:null,quote:null,features:null});
  expect(r.rows[0].reason).toMatch(/last verified ranking/i);expect(r.rankingAsOf).toBe(feed.rankingAsOf);
  expect(r.status).toBe("unavailable");
 });
 it("never carries prior-session or signed-out rankings into a new session",()=>{
  const incoming={...feed,status:"unavailable" as const,rankingAsOf:null,rows:[],sessionDate:"2026-12-04"};
  expect(preserveUnavailableRanking(incoming,feed).rows).toEqual([]);
  expect(preserveUnavailableRanking({...incoming,sessionDate:null},feed).rows).toEqual([]);
 });
});


it("shows only fresh research patterns and separates observed horizons from paper actions",()=>{
 const stamp=new Date(now-10000).toISOString();
 const patternContext={version:"classical-patterns-v1",closedAt:stamp,horizons:{return5m:.02,return15m:null,return60m:null},frames:[{minutes:1,closedBars:10}],patterns:[{id:"hammer" as const,direction:"bullish" as const,minutes:1,closedAt:stamp,level:9.5}]};
 const observed={...row,patternContext};
 const html=renderToStaticMarkup(<PaperMoverRows rows={[observed]} readings={{}} now={now}/>);
 expect(html).toContain("Hammer");expect(html).not.toContain(">WAIT<");expect(html).toContain("not a paper entry");expect(html).toContain("+2.00%");
 const stale=renderToStaticMarkup(<PaperMoverRows rows={[observed]} readings={{}} now={now+180000}/>);
 expect(stale).not.toContain("Hammer");expect(stale).toContain("unavailable or stale");
});

it("discloses missed reversal events, data-blocked evaluations and unavailable profitability on the main monitor",()=>{
 const html=renderToStaticMarkup(<PaperMomentumMonitor/>);
 expect(html).toContain("Independent reversal audit");
 expect(html).toContain("0 / 3");
 expect(html).toContain("0 / 4");
 expect(html).toContain("5,348 / 10,088");
 expect(html).toContain("No completed paper trades");
 expect(html).toContain("Not a calibrated trading probability");
});

it("shows same-direction pattern agreement without changing WAIT into a confirmed paper action",()=>{
 const stamp=new Date(now-10000).toISOString();
 const patternContext={version:"classical-patterns-v2",closedAt:stamp,horizons:{return5m:null,return15m:null,return60m:null},frames:[{minutes:1,closedBars:25}],patterns:[{id:"inverted-hammer" as const,direction:"bullish" as const,minutes:1,closedAt:stamp,level:9.5},{id:"falling-wedge" as const,direction:"bullish" as const,minutes:1,closedAt:stamp,level:10}]};
 const html=renderToStaticMarkup(<PaperMoverRows rows={[{...row,patternContext}]} readings={{}} now={now}/>);
 expect(html).toContain("Inverted Hammer");expect(html).toContain("Falling Wedge");expect(html).toContain("Bullish pattern agreement");expect(html).toContain("Cross-family");expect(html).not.toContain(">WAIT<");
 const conflict={...patternContext,patterns:[...patternContext.patterns,{id:"rising-wedge" as const,direction:"bearish" as const,minutes:1,closedAt:stamp,level:10}]};
 expect(renderToStaticMarkup(<PaperMoverRows rows={[{...row,patternContext:conflict}]} readings={{}} now={now}/>)).toContain("Conflicting pattern evidence");
});

it("preserves the last verified ranking through a weekend while stripping all live observations",()=>{
 const prior:TopMoverPaperFeed={status:"ready",feed:"IEX",mode:"sampled-rest",ruleVersion:"v1",checkedAt:new Date(now).toISOString(),sessionDate:"2026-12-04",marketState:"closed",rankingAsOf:new Date(now).toISOString(),rows:[row],coverage:{eligible:100,fresh:50},refreshAfterSeconds:30,reason:null};
 const incoming={...prior,status:"unavailable" as const,rows:[],rankingAsOf:null,reason:"Provider offline."};
 const r=preserveUnavailableRanking(incoming,prior);
 expect(r.rows).toHaveLength(1);
 expect(r.rows[0]).toMatchObject({symbol:"TEST",trade:null,quote:null,features:null,patternContext:null});
 expect(r.status).toBe("unavailable");
});
it("pauses the signal label when only an extended-hours ranking is available",()=>{
 const html=renderToStaticMarkup(<PaperMoverRows rows={[{...row,trade:null,rankPrice:10.5,reason:"After-hours ranking only"}]} readings={{}} now={now} paused marketState="after-hours"/>);
 expect(html).toContain("Paused");
 expect(html).toContain("Last ranking price");
 expect(html).toContain("Extended-hours move");
 expect(html).toContain("After-hours ranking only");
 expect(html).not.toContain("STRONG BUY");
});

it("retains the last completed session ranking before a new pre-market ranking arrives",()=>{
 const prior:TopMoverPaperFeed={status:"ready",feed:"IEX",mode:"sampled-rest",ruleVersion:"v1",checkedAt:"2026-12-04T20:59:00.000Z",sessionDate:"2026-12-04",marketState:"regular",rankingAsOf:"2026-12-04T20:59:00.000Z",rows:[row],coverage:{eligible:100,fresh:50},refreshAfterSeconds:2,reason:null};
 const incoming:TopMoverPaperFeed={status:"closed",feed:"IEX",mode:"sampled-rest",ruleVersion:"v1",checkedAt:"2026-12-07T13:15:00.000Z",sessionDate:"2026-12-07",marketState:"pre-market",rankingAsOf:null,rows:[],coverage:null,refreshAfterSeconds:10,reason:"Provider ranking unavailable."};
 const result=preserveUnavailableRanking(incoming,prior);
 expect(result.status).toBe("closed");
 expect(result.sessionDate).toBe("2026-12-04");
 expect(result.rows).toHaveLength(1);
 expect(result.rows[0]).toMatchObject({symbol:"TEST",trade:null,quote:null,features:null,patternContext:null});
});
