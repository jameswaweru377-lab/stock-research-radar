import {describe,it,expect} from "vitest";
import {valueInvestment} from "./investment-valuation";
const quotes={ZZTEST:{symbol:"ZZTEST",price:120,previousClose:100,changePercent:20,asOf:"2026-01-02T12:00:00Z"}};
describe("independent investment estimates",()=>{
it("values fractional shares using current independent price",()=>{const v=valueInvestment([{ticker:"ZZTEST",shares_displayed:"0.25"}],quotes);expect(v.total).toBe(30);expect(v.dailyChange).toBe(5);});
it("updates for newly purchased shares",()=>expect(valueInvestment([{ticker:"ZZTEST",shares_displayed:0.5}],quotes).total).toBe(60));
it("withholds full value when a new stock has no quote",()=>expect(valueInvestment([{ticker:"ZZTEST",shares_displayed:0.25},{ticker:"OTHER",shares_displayed:1}],quotes).total).toBeNull());
it("never replaces missing or malformed quantities with zero",()=>expect(valueInvestment([{ticker:"ZZTEST",shares_displayed:null}],quotes).total).toBeNull());
});
