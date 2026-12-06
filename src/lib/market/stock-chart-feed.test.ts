import {describe,expect,it} from "vitest";
import {delayedBarBoundary,reconcileStockBars} from "./stock-chart-feed";
import type {ChartBar} from "./chart-intervals";
const bar=(minute:number,close:number,volume=10):ChartBar=>({timestamp:new Date(Date.UTC(2026,11,4,16,minute)).toISOString(),open:close,high:close,low:close,close,volume});
describe("consolidated and venue feed handoff",()=>{
 it("only uses IEX for recent intervals and replaces old candles with SIP without mixing volume",()=>{
  const now=Date.UTC(2026,11,4,16,30),boundary=delayedBarBoundary(now,"1m");
  const sip=[bar(12,12.15,100),bar(13,12.18,200),bar(15,99),bar(14,12.17,0)];
  const iex=[bar(12,12.60,3),bar(14,12.61,3),bar(15,12.20,4),bar(19,12.23),bar(31,50)];
  expect(reconcileStockBars(sip,iex,boundary,now,true)).toEqual([sip[0],sip[1],iex[3-1],iex[3]]);
  const later=Date.UTC(2026,11,4,16,31);
  expect(reconcileStockBars([...sip,bar(15,12.21,400)],iex,delayedBarBoundary(later,"1m"),later,true).find(b=>b.timestamp===bar(15,0).timestamp)?.close).toBe(12.21);
 });
 it("keeps real flat candles, omits zero-volume carry-forwards and never substitutes IEX on closed sessions",()=>{
  const now=Date.UTC(2026,11,4,18);
  expect(reconcileStockBars([bar(12,12.15),bar(13,12.15,0)],[bar(15,12.60)],delayedBarBoundary(now,"1m"),now,false)).toEqual([bar(12,12.15)]);
 });
});
