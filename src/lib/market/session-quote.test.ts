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
 it("rejects stale, future, wrong-symbol, premarket or missing-baseline quotes",()=>{
  for(const invalid of [{...quote,asOf:"2026-11-27T16:40:00Z"},{...quote,asOf:"2026-11-30T16:00:00Z"},{...quote,asOf:"2026-11-30T17:00:00Z"},{...quote,asOf:"2026-11-30T14:00:00Z"},{...quote,symbol:"OTHER"},{...quote,previousCloseAsOf:"2026-11-25T05:00:00Z"},{...quote,previousCloseAsOf:null},{...quote,previousClose:0}])expect(currentSessionQuote(invalid,"EXEL",now)).toBeNull();
 });
 it("does not show yesterday as today outside the regular market session",()=>{
  expect(currentSessionQuote(quote,"EXEL",new Date("2026-11-30T21:01:00Z"))).toBeNull();
 });
});
