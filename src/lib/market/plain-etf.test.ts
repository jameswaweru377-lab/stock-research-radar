import {describe,expect,it} from "vitest";
import {gearedFund,plainTradedFund} from "./plain-etf";
describe("plain, traded funds",()=>{
 it("spots leveraged, inverse and single-stock daily funds by name",()=>{
  for(const name of ["Corgi RGTI 2x Daily ETF","Tradr 2X Long RGTI Daily ETF","ProShares Ultra Anthropic","Direxion Daily Anthropic Bull 2X ETF","ProShares UltraPro Short QQQ","Leverage Shares -1x Short TSLA","ProShares Short S&P500"])expect(gearedFund(name)).toBe(true);
  for(const name of ["SPDR S&P 500 ETF Trust","iShares Short Treasury Bond ETF","Vanguard Short-Term Bond ETF","Invesco QQQ Trust, Series 1","iShares 0-3 Month Treasury Bond ETF"])expect(gearedFund(name)).toBe(false);
 });
 it("needs at least $1M traded on the last day",()=>{
  expect(plainTradedFund({name:"SPDR S&P 500 ETF Trust",session:{close:600,volume:50_000_000}})).toBe(true);
  expect(plainTradedFund({name:"Tiny Theme ETF",session:{close:11.64,volume:51}})).toBe(false);
  expect(plainTradedFund({name:"No Session ETF"})).toBe(false);
 });
});
