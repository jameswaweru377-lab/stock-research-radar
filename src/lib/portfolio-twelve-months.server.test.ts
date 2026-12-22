import {expect,it} from "vitest";
import {applySnowflakeTwelveMonths,loadSnowflakeTwelveMonths} from "./portfolio-twelve-months.server";
import type {SnowflakeEvidence} from "./portfolio-snowflake";
import type {LatestTwelveMonths} from "./sec/latest-twelve-months";

const evidence:SnowflakeEvidence={session:"2026-12-18",generatedAt:"",source:"fixture",fiscalYear:"CY2025",balanceSheet:"CY2025Q4I",fundamentalsFetchedAt:null,
 issuers:{AAA:{issuer:"0000000001",value:40,growth:60,profitability:null,health:50},BBB:{issuer:"0000000002",value:70,growth:null,profitability:55,health:null}},
 reasons:{AAA:{profitability:"cash-flow-missing"},BBB:{growth:"prior-sales-missing",health:"balance-missing"}},
 growthFilings:{AAA:{changePercent:10,years:1,latestEnd:"2025-12-31",priorEnd:"2024-12-31",filed:"2026-02-20",sourceUrl:"https://www.sec.gov/Archives/edgar/data/1/x/a.htm",longYear:false}}};
const t=(over:Partial<LatestTwelveMonths>):LatestTwelveMonths=>({end:"2026-09-30",growth:{percent:5,years:3},netMargin:10,fcfMargin:-10,
 balance:{date:"2026-09-30",liabilitiesToAssets:.4,currentRatio:2},financial:false,sourceUrl:"https://www.sec.gov/Archives/edgar/data/1/x/",...over});

it("replaces Growth, Profitability and Health with the latest twelve months, never Value",async()=>{
 const results=await loadSnowflakeTwelveMonths(evidence,async(_cik,symbol)=>symbol==="AAA"?t({}):t({growth:null,netMargin:null,balance:null}));
 const out=applySnowflakeTwelveMonths(evidence,results);
 expect(out.issuers.AAA).toEqual({issuer:"0000000001",value:40,growth:60,profitability:50,health:75});
 expect(out.reasons?.AAA).toBeUndefined();
 expect(out.growthFilings).toBeUndefined();
 expect(out.twelveMonths?.AAA).toMatchObject({end:"2026-09-30",axes:["growth","profitability","health"],growthYears:3,balanceDate:"2026-09-30",cashDebt:false});
 // Nothing usable keeps the full-year scores and reasons.
 expect(out.issuers.BBB).toEqual(evidence.issuers.BBB);
 expect(out.reasons?.BBB).toEqual(evidence.reasons?.BBB);
 expect(out.twelveMonths?.BBB).toBeUndefined();
});
it("keeps full-year scores when lookups fail or are not ready",async()=>{
 const results=await loadSnowflakeTwelveMonths(evidence,async()=>{throw Error("SEC unavailable");});
 expect(applySnowflakeTwelveMonths(evidence,results)).toBe(evidence);
});
