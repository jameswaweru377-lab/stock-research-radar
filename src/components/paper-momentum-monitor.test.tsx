import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PaperMoverRows } from "./paper-momentum-monitor";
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
