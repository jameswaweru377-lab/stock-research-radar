import {describe,it,expect} from "vitest";
import {accountingHighlights} from "./accounting-highlights";
import type {AccountingQualityEvidence} from "../sec/accounting-quality";
const obs=(metric:string,value:number,periodEnd="2025-12-31")=>({metric,label:metric,value,unit:"percent" as const,periodStart:"2025-01-01",periodEnd,basis:"Reported annual inputs",filed:"2026-02-01",sourceUrls:["https://www.sec.gov/Archives/edgar/data/1/000000000126000001/"]});
const evidence={status:"partial",source:"SEC EDGAR",retrievedAt:"2026-11-30T16:00:00Z",observations:[obs("annualDilutedEpsGrowth",20),obs("freeCashFlowMargin",0),obs("returnOnEquity",-3)],unavailable:[{metric:"researchIntensity",label:"Research intensity",reason:"Not reported"}],cautions:[]} as AccountingQualityEvidence;
describe("shortlist financial quality highlights",()=>{
  it("preserves zero and negative verified metrics and keeps additional coverage distinct from the score",()=>{
    expect(accountingHighlights(evidence)).toMatchObject({available:3,total:4,observations:[{metric:"annualDilutedEpsGrowth",value:20},{metric:"freeCashFlowMargin",value:0},{metric:"returnOnEquity",value:-3}]});
  });
  it("does not invent highlights from missing or impossible evidence",()=>{
    expect(accountingHighlights(undefined)).toBeNull();
    const invalid={...evidence,observations:[obs("annualDilutedEpsGrowth",Infinity),obs("freeCashFlowMargin",30,"2027-12-31")]};
    expect(accountingHighlights(invalid)?.observations).toEqual([]);
    expect(accountingHighlights({...evidence,status:"unavailable",observations:[]} )?.available).toBe(0);
  });
});
