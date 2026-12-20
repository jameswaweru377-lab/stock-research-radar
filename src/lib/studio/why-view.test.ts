import {describe,expect,it} from "vitest";
import {whyView} from "./why-view";
const ev=(over:object[])=>over as never;
describe("whyView",()=>{
 it("shows the unmeasured, no-reason case",()=>{
  const v=whyView("Move: the last hour could not be measured.\nReason: No verified reason found.\nMissing: x",ev([
   {id:"E1",kind:"note",text:"Price: not enough recent one-minute data to measure the last hour."},
   {id:"E2",kind:"note",text:"SEC filings: could not be checked."},
   {id:"E3",kind:"news",at:"2026-12-16T03:01:00Z",timing:"before",text:'News 22:01 ET (fiscal.ai): "AMD files notice" - published BEFORE the main move.'},
   {id:"E4",kind:"news",at:"2026-12-15T22:31:00Z",timing:"old",text:'News 17:31 ET (fiscal.ai): "Stifel keeps Buy" - published long before the move.'},
   {id:"E5",kind:"market",text:"Market: the S&P 500 (SPY) changed -0.0% over the same hour."}]));
  expect(v.move.tag).toBe("Not measured");expect(v.reason.tag).toBe("No verified reason");expect(v.market.tag).toBe("S&P 500 · -0.0%");
  expect(v.coverage.map(c=>c.state)).toEqual(["ok","fail","fail","ok","fail","skip","skip"]);
  expect(v.timeline.map(t=>[t.time,t.title,t.chip,t.dim])).toEqual([["22:01 ET","AMD files notice","Before the move",false],["17:31 ET","Stifel keeps Buy","Too old",true]]);
 });
 it("shows a likely reason with its citation",()=>{
  const v=whyView("Move: +4.20% from 09:30 to 09:55 ET.\nReason: LIKELY - news at 09:20 ET fits the jump [E3].\nMissing: none",ev([{id:"E3",kind:"news",at:"x",timing:"before",text:'News 09:20 ET (wire): "Deal" - published BEFORE the main move.'}]));
  expect(v.move.tag).toBe("Measured");expect(v.reason).toMatchObject({tag:"Likely reason",body:"news at 09:20 ET fits the jump [E3]."});
 });
});

it("shows sourced technical readings and partial coverage",()=>{
 const v=whyView("Move: SNDK fell 4.4% in the completed session. [E1]\\nReason: No verified reason found.\\nMissing: No confirmed catalyst",ev([
  {id:"E1",kind:"price",text:"Price: -4.4% Completed session."},
  {id:"E2",kind:"technical",metric:"RSI (14)",value:46.2,unit:"index",interpretation:"Neutral region",source:"Alpaca SIP",text:"Technical: RSI (14) = 46.20"},
  {id:"E3",kind:"technical",metric:"SMA 200",value:null,unit:"USD",interpretation:"Insufficient history",source:"Alpaca SIP",text:"Technical: SMA 200 unavailable"}
 ]));
 expect(v.technical).toHaveLength(2);
 expect(v.technical[0]).toMatchObject({name:"RSI (14)",value:46.2,interpretation:"Neutral region"});
 expect(v.coverage.find(c=>c.label==="Technical analysis · partial")?.state).toBe("ok");
});
