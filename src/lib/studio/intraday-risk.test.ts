import {describe,it,expect} from "vitest";
import { assessIntradayRisk, regularSessionExpected, applyIntradayRisk } from "./intraday-risk";
import {deriveStudioSnapshot, unavailableFundamentals, unavailablePerformance, deriveMarketResearch} from "./snapshot-logic";
const now=new Date("2026-11-30T16:30:00Z");
const bar=(t:string,c:number)=>({t,c});
describe("intraday research guard",()=>{
 it("detects a rapid decline even on a first visit",()=>{
  const result=assessIntradayRisk([bar("2026-11-30T15:55:00Z",100),bar("2026-11-30T16:25:00Z",93)],now);
  expect(result).toMatchObject({status:"review",change30m:-7});
 });
 it("does not infer returns from stale or missing observations",()=>{
  expect(assessIntradayRisk([bar("2026-11-30T15:00:00Z",100)],now).status).toBe("unavailable");
 });
 it("does not treat weekends as regular trading hours",()=>{
  expect(regularSessionExpected(new Date("2026-11-29T16:30:00Z"))).toBe(false);
  expect(regularSessionExpected(now)).toBe(true);
 });
 it("withholds scores on a price shock without changing fundamentals",()=>{
  const p=unavailablePerformance("AAPL","test"),f=unavailableFundamentals("AAPL","test");
  const s=deriveStudioSnapshot(deriveMarketResearch(p,[]),[{symbol:"AAPL",name:"Apple",sector:"Technology",industry:"Hardware",performance:p,fundamentals:f,status:"researched",score:90,reasons:[],cautions:[]}],{status:"ok",source:"test",retrievedAt:now.toISOString(),reason:null,items:[]},now);
  const result=applyIntradayRisk(s,{source:"Alpaca IEX 5-minute bars",checkedAt:now.toISOString(),sessionExpected:true,signals:{AAPL:{status:"review",asOf:now.toISOString(),change30m:-7,change60m:null,drawdown:-7}}},now);
  expect(result.companies[0]).toMatchObject({status:"under-review",score:null,fundamentals:f});
 });
});
