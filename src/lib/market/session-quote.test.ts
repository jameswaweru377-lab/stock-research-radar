import {describe, expect, it} from "vitest";
import {currentSessionQuote,lastCloseQuote} from "./session-quote";
const now=new Date("2026-11-30T16:42:00Z");
const quote={symbol:"EXEL",price:66.55,asOf:"2026-11-30T16:40:22.027604336Z",previousClose:67.62,previousCloseAsOf:"2026-11-27T05:00:00Z",changePercent:1.2};
describe("current-session return",()=>{
 it("computes the current negative move from the same-feed prior session, not a cached historical return",()=>{
  const result=currentSessionQuote(quote,"EXEL",now);
  expect(result?.changePercent).toBeCloseTo(-1.58237,4);
  expect(result?.price).toBe(66.55);
 });
 it("rejects future, wrong-symbol and over-seven-day observations",()=>{
  for(const invalid of [{...quote,asOf:"2026-11-30T17:00:00Z"},{...quote,symbol:"OTHER"},{...quote,asOf:"2026-11-20T16:40:00Z"}])
   expect(currentSessionQuote(invalid,"EXEL",now)).toBeNull();
 });
 it("keeps the last known quote visible as stale outside regular hours",()=>{
  const result=currentSessionQuote(quote,"EXEL",new Date("2026-11-30T21:01:00Z"));
  expect(result).toMatchObject({price:66.55,status:"stale",session:"regular"});
 });
 it("accepts a fresh pre-market delayed SIP observation",()=>{
  const value={...quote,asOf:"2026-11-30T13:50:00Z",marketEvidence:{feed:"delayed_sip"}};
  expect(currentSessionQuote(value,"EXEL",new Date("2026-11-30T14:00:00Z"))).toMatchObject({status:"current",session:"pre-market",feed:"delayed_sip"});
 });
 it("accepts a fresh after-hours delayed SIP observation",()=>{
  const value={...quote,asOf:"2026-11-30T21:55:00Z",marketEvidence:{feed:"delayed_sip"}};
  expect(currentSessionQuote(value,"EXEL",new Date("2026-11-30T22:00:00Z"))).toMatchObject({status:"current",session:"after-hours",feed:"delayed_sip"});
 });
 it("accepts an overnight indicative midpoint and keeps its missing baseline explicit",()=>{
  const value={symbol:"NVDA",price:100,asOf:"2026-12-07T01:29:00Z",previousClose:null,previousCloseAsOf:null,changePercent:null,priceKind:"indicative-midpoint",marketEvidence:{feed:"overnight"}};
  expect(currentSessionQuote(value,"NVDA",new Date("2026-12-07T01:30:00Z"))).toMatchObject({price:100,status:"current",session:"overnight",feed:"overnight",previousClose:null,changePercent:null});
 });
});

describe("last full session move for watchlists", () => {
  const raw = { symbol: "NVDA", price: 141.77, asOf: "2026-12-19T00:59:58Z", previousClose: 137.77, feed: "delayed_sip",
    marketEvidence: { feed: "delayed_sip", dailyBar: { asOf: "2026-12-18T05:00:00Z", close: 141.22 }, previousDailyBar: { asOf: "2026-12-17T05:00:00Z", close: 137.77 } } };
  const at = (iso: string) => new Date(iso);
  it("uses close against close on a weekend, leaving out after-hours trades", () => {
    const now = at("2026-12-19T11:00:00Z"), q = lastCloseQuote(raw, currentSessionQuote(raw, "NVDA", now), now)!;
    expect(q.price).toBe(141.22);
    expect(q.changePercent).toBeCloseTo(2.505, 2);
  });
  it("keeps the live move during regular hours and when the daily bars are missing", () => {
    const open = at("2026-12-18T16:00:00Z"), live = currentSessionQuote({ ...raw, asOf: "2026-12-18T15:59:00Z" }, "NVDA", open);
    expect(lastCloseQuote(raw, live, open)).toBe(live);
    const weekend = at("2026-12-19T11:00:00Z"), bare = { ...raw, marketEvidence: { feed: "delayed_sip" } }, q = currentSessionQuote(bare, "NVDA", weekend);
    expect(lastCloseQuote(bare, q, weekend)).toBe(q);
  });
  it("does not use a bar from a session that has not finished", () => {
    const early = at("2026-12-18T12:00:00Z"), today = { ...raw, marketEvidence: { ...raw.marketEvidence, dailyBar: { asOf: "2026-12-18T05:00:00Z", close: 140 } } };
    const q = currentSessionQuote({ ...today, asOf: "2026-12-18T11:59:00Z" }, "NVDA", early);
    expect(lastCloseQuote(today, q, early)).toBe(q);
  });
});
