import {describe, expect, it} from "vitest";
import {currentSessionQuote} from "./session-quote";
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
