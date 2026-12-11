import {describe,it,expect} from "vitest";
import {holdingShares,valueInvestment} from "./investment-valuation";
const quotes={ZZTEST:{symbol:"ZZTEST",price:120,previousClose:100,changePercent:20,asOf:"2026-01-02T12:00:00Z"}};
describe("independent investment estimates",()=>{
it("values fractional shares using current independent price",()=>{const v=valueInvestment([{ticker:"ZZTEST",shares_displayed:"0.25"}],quotes);expect(v.total).toBe(30);expect(v.dailyChange).toBe(5);});
it("updates for newly purchased shares",()=>expect(valueInvestment([{ticker:"ZZTEST",shares_displayed:0.5}],quotes).total).toBe(60));
it("withholds full value when a new stock has no quote",()=>expect(valueInvestment([{ticker:"ZZTEST",shares_displayed:0.25},{ticker:"OTHER",shares_displayed:1}],quotes).total).toBeNull());
it("never replaces missing or malformed quantities with zero",()=>expect(valueInvestment([{ticker:"ZZTEST",shares_displayed:null}],quotes).total).toBeNull());
it("estimates open-holdings profit and return from complete USD purchase costs", () => {
  const v = valueInvestment([{ ticker: "ZZTEST", shares_displayed: "0.25", purchase_cost_usd: "24" }], quotes);
  expect(v.profitLoss).toBe(6);
  expect(v.totalReturn).toBe(25);
});
it("keeps total profit and return unavailable when any open holding lacks cost basis", () => {
  const v = valueInvestment([
    { ticker: "ZZTEST", shares_displayed: "0.25", purchase_cost_usd: "24" },
    { ticker: "ZZTEST", shares_displayed: "0.5", purchase_cost_usd: null },
  ], quotes);
  expect(v.total).toBe(90);
  expect(v.profitLoss).toBeNull();
  expect(v.totalReturn).toBeNull();
});
});
describe("rounded share counts",()=>{
it("uses the share count implied by cost and average price when it rounds to the displayed count",()=>{
  // 3.20 / 600 = 0.005333 shares, displayed by the source as 0.005.
  const row={ticker:"ZZTEST",shares_displayed:0.005,avg_purchase_price_usd:600,purchase_cost_usd:3.2};
  expect(holdingShares(row)).toBeCloseTo(0.0053333,6);
  const v=valueInvestment([row],quotes);
  expect(v.total).toBeCloseTo(0.64,6);
  expect(v.profitLoss).toBeCloseTo(-2.56,6);
});
it("keeps the displayed count when the implied count does not match it",()=>{
  expect(holdingShares({ticker:"ZZTEST",shares_displayed:0.005,avg_purchase_price_usd:600,purchase_cost_usd:6})).toBe(0.005);
});
it("keeps whole-share counts and rows without cost data as displayed",()=>{
  expect(holdingShares({ticker:"ZZTEST",shares_displayed:3,avg_purchase_price_usd:2.99,purchase_cost_usd:9})).toBe(3);
  expect(holdingShares({ticker:"ZZTEST",shares_displayed:"0.25"})).toBe(0.25);
  expect(holdingShares({ticker:"ZZTEST",shares_displayed:null,avg_purchase_price_usd:600,purchase_cost_usd:3.2})).toBeNull();
});
});
