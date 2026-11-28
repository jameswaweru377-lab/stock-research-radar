import { describe, expect, it } from "vitest";
import { calculateContribution } from "./budget";
describe("contribution affordability arithmetic",()=>{
 it("requires explicit FX and cost assumptions, never estimates a live rate",()=>{
  expect(calculateContribution({contributionKes:10000,kesPerUsd:null,conversionFeePercent:0,fixedFeeUsd:0,priceUsd:100})).toBeNull();
 });
 it("estimates net USD and whole-share affordability with explicit fees",()=>{
  expect(calculateContribution({contributionKes:10000,kesPerUsd:125,conversionFeePercent:2,fixedFeeUsd:1,priceUsd:25})).toEqual({convertedUsd:80,conversionCostUsd:1.6,netUsd:77.4,wholeShares:3,unusedUsd:2.4});
 });
 it("returns a zero usable amount if fees exceed funds, not a negative share amount",()=>{
  expect(calculateContribution({contributionKes:1000,kesPerUsd:100,conversionFeePercent:0,fixedFeeUsd:12,priceUsd:50})).toMatchObject({netUsd:0,wholeShares:0,unusedUsd:0});
 });
 it("rejects invalid costs and optionally omits share affordability when price is absent",()=>{
  const base={contributionKes:10000,kesPerUsd:125,conversionFeePercent:0,fixedFeeUsd:0,priceUsd:null};
  expect(calculateContribution(base)).toMatchObject({netUsd:80,wholeShares:null,unusedUsd:null});
  expect(calculateContribution({...base,conversionFeePercent:101})).toBeNull();
  expect(calculateContribution({...base,priceUsd:0})).toBeNull();
 });
});
