import { describe,expect,it } from "vitest";
import { companyTabFromHash, companyResearchSummary, safeCompanyForDetails } from "./stock-detail";
import type { CompanyResearch, StudioSnapshot } from "./types";
const now=Date.parse("2026-11-29T06:00:00Z");
const stamp=new Date(now).toISOString();
const company={symbol:"ANF",status:"researched",score:80,performance:{status:"ok"},fundamentals:{status:"ok",financialHealth:"Strong",valuation:"Mid-range multiple"},reasons:[],cautions:[]} as unknown as CompanyResearch;
const snapshot={generatedAt:stamp,news:{status:"ok",retrievedAt:stamp,items:[]}} as unknown as StudioSnapshot;
describe("stock research page",()=>{
 it("keeps old section hashes reachable in their corresponding new tabs",()=>{
  expect(companyTabFromHash("#financials")).toBe("financials");
  expect(companyTabFromHash("#technicals")).toBe("technicals");
  expect(companyTabFromHash("#dilution")).toBe("risks");
  expect(companyTabFromHash("#catalysts")).toBe("filings");
  expect(companyTabFromHash("#performance")).toBe("overview");
  expect(companyTabFromHash("#unknown")).toBe("overview");
 });
 it("shows an assessed priority only with verified fresh matching evidence",()=>{
  expect(companyResearchSummary(company,snapshot,now)).toMatchObject({priority:80,status:"Evidence assessed",financialHealth:"Strong",valuation:"Mid-range multiple"});
  const stale=companyResearchSummary(company,snapshot,now+16*60000);
  expect(stale).toMatchObject({priority:null,status:"Evidence incomplete",developments:"Check needed"});
  expect(safeCompanyForDetails(company,snapshot,now+16*60000)?.score).toBeNull();
 });
 it("pauses rankings on a material review even with strong reported financials",()=>{
  const flagged={...company,status:"under-review" as const,score:80};
  expect(safeCompanyForDetails(flagged,snapshot,now)?.score).toBeNull();
  expect(companyResearchSummary(flagged,snapshot,now)).toMatchObject({priority:null,status:"Under review",financialHealth:"Strong",developments:"Under review"});
 });
 it("does not substitute a missing company or failed news feed with a positive decision",()=>{
  expect(companyResearchSummary(undefined,null,now)).toMatchObject({status:"Evidence incomplete",priority:null,financialHealth:"Unassessed",valuation:"Unassessed"});
  const failed={...snapshot,news:{...snapshot.news,status:"unavailable" as const}};
  expect(companyResearchSummary(company,failed,now).priority).toBeNull();
 });
});
