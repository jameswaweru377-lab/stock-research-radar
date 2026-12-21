import {describe,expect,it} from "vitest";
import {comparePreviousClose,crossCheckSource,validPriceCheckFile} from "./price-crosscheck";

// Synthetic prices only. 2026-12-04 is a Friday; a quote from Monday 2026-12-07 carries Friday's close as its previous close.
const session="2026-12-04",monday="2026-12-07T15:00:00Z";
describe("comparePreviousClose",()=>{
 it("matches when the feeds agree within 1%",()=>{
  const c=comparePreviousClose("AAPL",session,100,{previousClose:100.4,asOf:monday});
  expect(c.status).toBe("match");expect(c.differencePercent).toBeCloseTo(0.4);
 });
 it("flags a gap above 1%",()=>{
  const c=comparePreviousClose("AAPL",session,100,{previousClose:102,asOf:monday});
  expect(c.status).toBe("mismatch");expect(c.reason).toContain("2.00%");
 });
 it("names a likely split when the closes differ by a split ratio, either way",()=>{
  expect(comparePreviousClose("NVDA",session,1000,{previousClose:100,asOf:monday}).reason).toContain("about 10 times");
  expect(comparePreviousClose("NVDA",session,50,{previousClose:100.5,asOf:monday}).reason).toContain("about 2 times");
 });
 it("does not compare a quote from the same or an earlier session",()=>{
  expect(comparePreviousClose("AAPL",session,100,{previousClose:50,asOf:"2026-12-04T20:00:00Z"}).status).toBe("unchecked");
  expect(comparePreviousClose("AAPL",session,100,{previousClose:50,asOf:"2026-12-03T20:00:00Z"}).status).toBe("unchecked");
 });
 it("treats missing or invalid prices as unchecked, never as a match",()=>{
  for(const [close,quote] of [[null,{previousClose:100,asOf:monday}],[0,{previousClose:100,asOf:monday}],[100,null],[100,{previousClose:null,asOf:monday}],[100,{previousClose:Number.NaN,asOf:monday}],[100,{previousClose:100,asOf:null}]] as const)
   expect(comparePreviousClose("AAPL",session,close,quote).status).toBe("unchecked");
 });
});
describe("validPriceCheckFile",()=>{
 it("accepts the saved shape and rejects others",()=>{
  expect(validPriceCheckFile({version:1,session,checkedAt:monday,source:crossCheckSource,checks:[{symbol:"AAPL",status:"match"}]})).toBe(true);
  for(const bad of [null,{},{version:2,session,checkedAt:monday,source:crossCheckSource,checks:[]},{version:1,session:"x",checkedAt:monday,source:crossCheckSource,checks:[]},{version:1,session,checkedAt:monday,source:crossCheckSource,checks:[{symbol:"AAPL",status:"maybe"}]}])
   expect(validPriceCheckFile(bad)).toBe(false);
 });
});
