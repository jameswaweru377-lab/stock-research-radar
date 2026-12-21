import {describe,expect,it} from "vitest";
import {applyValueAlternatives,averageSalesGrowth,issuerSnowflake,relativeMultipleScore,type SnowflakeEvidence,type SnowflakeFacts} from "./portfolio-snowflake";

const base:SnowflakeFacts={annual:true,balance:true,pe:null,peerPes:[],revenueGrowth:null,netMargin:30,fcfMargin:null,liabilitiesToAssets:null,currentRatio:null,sic:"6021"};
it("scores banks and other financial filers on net margin alone, and others on both margins",()=>{
 expect(issuerSnowflake(base).profitability).toBe(100);
 expect(issuerSnowflake({...base,netMargin:-10}).profitability).toBe(30);
 expect(issuerSnowflake({...base,sic:"3674"}).profitability).toBeNull();
 expect(issuerSnowflake({...base,sic:"3674",fcfMargin:10}).profitability).toBe(85);
 expect(issuerSnowflake({...base,annual:false}).profitability).toBeNull();
 // Financial health stays withheld for financial filers.
 expect(issuerSnowflake({...base,liabilitiesToAssets:.9,currentRatio:1}).health).toBeNull();
});

it("ranks a positive multiple against at least three peers, below one included",()=>{
 expect(relativeMultipleScore(.5,[.4,1,2,3])).toBe(75);
 expect(relativeMultipleScore(2,[2,2,4])).toBe(100*(0.5+0.5+1)/3);
 expect(relativeMultipleScore(2,[1,3])).toBeNull();
 expect(relativeMultipleScore(0,[1,2,3])).toBeNull();
 expect(relativeMultipleScore(-1,[1,2,3])).toBeNull();
});

const evidence=(reason:string|undefined,value:number|null=null):SnowflakeEvidence=>({session:"2026-12-18",generatedAt:"",source:"fixture",fiscalYear:"CY2025",balanceSheet:"CY2025Q4I",fundamentalsFetchedAt:null,
 issuers:{LOSS:{issuer:"0000000001",value,growth:40,profitability:20,health:50}},
 reasons:reason?{LOSS:{value:reason as never,growth:"sales-missing"}}:{},
 valueAlternatives:{LOSS:{basis:"sales",score:62.5,peers:4}}});
it("uses price to sales only when every P/E route ended on a confirmed loss",()=>{
 const scored=applyValueAlternatives(evidence("positive-earnings-missing"));
 expect(scored.issuers.LOSS.value).toBe(62.5);
 expect(scored.valueBasis).toEqual({LOSS:"sales"});
 expect(scored.reasons).toEqual({LOSS:{growth:"sales-missing"}});
 expect("valueAlternatives" in scored).toBe(false);
 // An unverified filing, a missing close or an existing P/E score is never replaced.
 for(const reason of ["value-filing-unverified","close-missing","shares-incompatible"]){
  const kept=applyValueAlternatives(evidence(reason));
  expect(kept.issuers.LOSS.value).toBeNull();
  expect(kept.valueBasis).toBeUndefined();
 }
 expect(applyValueAlternatives(evidence(undefined,70)).issuers.LOSS.value).toBe(70);
 const thin={...evidence("positive-earnings-missing"),valueAlternatives:{LOSS:{basis:"book" as const,score:50,peers:2}}};
 expect(applyValueAlternatives(thin).issuers.LOSS.value).toBeNull();
});

describe("average sales growth", () => {
  it("compounds over the longest span up to three years with positive starting sales", () => {
    expect(averageSalesGrowth([133.1, 121, 110, 100])).toMatchObject({ years: 3 });
    expect(averageSalesGrowth([133.1, 121, 110, 100])!.percent).toBeCloseTo(10, 6);
    expect(averageSalesGrowth([120, 100, null, null])).toMatchObject({ years: 1 });
    expect(averageSalesGrowth([121, 110, 100, 0])!.years).toBe(2);
    expect(averageSalesGrowth([null, 100, 90, 80])).toBeNull();
    expect(averageSalesGrowth([100, null, null, null])).toBeNull();
  });
});
