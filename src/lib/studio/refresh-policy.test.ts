import {describe,it,expect} from "vitest";
import {STUDIO_REFRESH_MS,studioRefreshDue,studioRefreshSlot,reusableFinancialEvidence} from "./refresh-policy";
describe("ten-minute research refresh",()=>{
 const open=Date.parse("2026-11-30T15:40:00Z");
 it("refreshes once per ten minutes in visible trading hours, never while hidden or closed",()=>{
  expect(STUDIO_REFRESH_MS).toBe(600000);
  expect(studioRefreshDue(open,open-599999,true,false)).toBe(false);
  expect(studioRefreshDue(open,open-600000,true,false)).toBe(true);
  expect(studioRefreshDue(open,open-600000,false,false)).toBe(false);
  expect(studioRefreshDue(open,open-600000,true,true)).toBe(false);
  const closed=Date.parse("2026-11-30T22:00:00Z");
  expect(studioRefreshDue(closed,closed-600000,true,false)).toBe(false);
  expect(studioRefreshSlot(open+1000)).toBe(studioRefreshSlot(open));
  expect(studioRefreshSlot(open+600000)).toBe(studioRefreshSlot(open)+1);
 });
 it("only caches an actual retrieved financial evidence result, never a transient failure",()=>{
  expect(reusableFinancialEvidence({retrievedAt:null},open)).toBe(false);
  expect(reusableFinancialEvidence({retrievedAt:"invalid"},open)).toBe(false);
  expect(reusableFinancialEvidence({retrievedAt:new Date(open-3600000).toISOString()},open)).toBe(true);
  expect(reusableFinancialEvidence({retrievedAt:new Date(open-3*86400000).toISOString()},open)).toBe(false);
 });
});

import { rotatingEvidenceOrder, expireStudioRankings } from "./refresh-policy";
import { deriveMarketResearch,deriveStudioSnapshot,unavailableFundamentals,unavailablePerformance } from "./snapshot-logic";
it("rotates incomplete provider work fairly instead of starting from the same alphabetical names",()=>{
 const order=["A","B","C","D"];
 expect(rotatingEvidenceOrder(order,0)).toEqual(order);
 expect(rotatingEvidenceOrder(order,1)).toEqual(["B","C","D","A"]);
 expect(rotatingEvidenceOrder(order,4)).toEqual(order);
});
it("retains research evidence but withholds expired scores during a failed refresh",()=>{
 const now=new Date("2026-11-30T15:40:00Z"),p=unavailablePerformance("AAPL","fixture"),f=unavailableFundamentals("AAPL","fixture");
 const snapshot=deriveStudioSnapshot(deriveMarketResearch(p,[]),[{symbol:"AAPL",name:"Apple",sector:"Technology",industry:"Hardware",performance:p,fundamentals:f,status:"researched",score:80,cautions:[],reasons:[]}],{status:"ok",source:"fixture",items:[],retrievedAt:now.toISOString(),reason:null},now);
 expect(expireStudioRankings(snapshot,now.getTime()+600000)).toBe(snapshot);
 const expired=expireStudioRankings(snapshot,now.getTime()+16*60000);
 expect(expired.companies[0]).toMatchObject({symbol:"AAPL",score:null,status:"insufficient",performance:p,fundamentals:f});
 expect(expired.generatedAt).toBe(snapshot.generatedAt);
});
