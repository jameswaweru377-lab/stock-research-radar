import { describe, expect, it } from "vitest";
import { assessAccountingQuality } from "./accounting-quality";
import type {SecFinancialFact} from "./types";
import { assessFundamentals } from "../studio/fundamentals";

const now = new Date("2026-11-28T12:00:00Z");
const retrievedAt = "2026-11-28T11:00:00Z";
const url = "https://www.sec.gov/Archives/edgar/data/1/000000000126000001/";
function annual(metric:string,value:number,overrides:Partial<SecFinancialFact> = {}):SecFinancialFact {
  return {metric,label:metric,taxonomy:"us-gaap",tag:metric,value,unit:"USD",start:"2025-01-01",end:"2025-12-31",
    form:"10-K",filed:"2026-02-15",fiscalYear:2025,fiscalPeriod:"FY",accession:"0000000001-26-000001",frame:null,sourceUrl:url,...overrides};
}
function prior(metric:string,value:number,overrides:Partial<SecFinancialFact> = {}) {
  return annual(metric,value,{start:"2024-01-01",end:"2024-12-31",...overrides});
}
function balance(metric:string,value:number,end:string) {
  return annual(metric,value,{start:null,end});
}
function sample():Record<string,SecFinancialFact[]> {
  return {
    revenue:[annual("revenue",1000),prior("revenue",800)],
    netIncome:[annual("netIncome",100),prior("netIncome",80)],
    operatingCashFlow:[annual("operatingCashFlow",180)],
    capitalExpenditures:[annual("capitalExpenditures",60)],
    stockholdersEquity:[balance("stockholdersEquity",600,"2025-12-31"),balance("stockholdersEquity",400,"2024-12-31")],
    totalAssets:[balance("totalAssets",1100,"2025-12-31"),balance("totalAssets",900,"2024-12-31")],
    totalLiabilities:[balance("totalLiabilities",500,"2025-12-31")],
    dilutedEps:[annual("dilutedEps",2,{unit:"USD/shares"}),prior("dilutedEps",1.6,{unit:"USD/shares"})],
    weightedBasicShares:[annual("weightedBasicShares",50,{unit:"shares"}),prior("weightedBasicShares",45,{unit:"shares"})],
    weightedDilutedShares:[annual("weightedDilutedShares",55,{unit:"shares"})],
    researchAndDevelopment:[annual("researchAndDevelopment",100)],
    stockBasedCompensation:[annual("stockBasedCompensation",70)],
    dividendsPaid:[annual("dividendsPaid",20)],
    commonStockRepurchases:[annual("commonStockRepurchases",30)],
    commonStockIssuanceProceeds:[annual("commonStockIssuanceProceeds",20)],
    inventory:[balance("inventory",100,"2025-12-31"),balance("inventory",50,"2024-12-31")],
    accountsReceivable:[balance("accountsReceivable",200,"2025-12-31"),balance("accountsReceivable",100,"2024-12-31")],
    costOfRevenue:[annual("costOfRevenue",600)],
    sharesOutstanding:[balance("sharesOutstanding",50,"2025-12-31")],
  };
}
describe("accounting quality evidence",()=>{
  it("derives comparable annual ratios with reported inputs, explicit units and linked periods",()=>{
    const quality = assessAccountingQuality(sample(),retrievedAt,now);
    const values = Object.fromEntries(quality.observations.map(r=>[r.metric,r.value]));
    expect(quality.status).toBe("partial");
    expect(values).toMatchObject({freeCashFlowMargin:12,returnOnEquity:20,returnOnAssets:10,operatingCashConversion:1.8,
      annualDilutedEpsGrowth:25,researchIntensity:10,capexIntensity:6,dividendPayoutRatio:20,buybackIntensity:3,shareIssuanceIntensity:2,inventoryTurnover:8});
    expect(values.stockCompensationIntensity).toBeCloseTo(7);
    expect(values.weightedBasicShareGrowth).toBeCloseTo(11.11111);
    expect(values.weightedShareDilutionSpread).toBeCloseTo(10);
    expect(values.receivablesTurnover).toBeCloseTo(1000/150);
    expect(quality.observations.find(r=>r.metric==="returnOnEquity")).toMatchObject({
      periodStart:"2025-01-01",periodEnd:"2025-12-31",filed:"2026-02-15",unit:"percent",sourceUrls:[url],
    });
  });
  it("does not annualize quarters, mix currencies, use future filings or substitute absent capital expenditure or opening equity",()=>{
    const history = sample();
    history.capitalExpenditures=[annual("capitalExpenditures",60,{unit:"EUR"})];
    history.stockholdersEquity=[balance("stockholdersEquity",600,"2025-12-31"),balance("stockholdersEquity",400,"2024-09-30")];
    history.dilutedEps=[annual("dilutedEps",5,{unit:"USD/shares",filed:"2027-01-01"}),prior("dilutedEps",1.6,{unit:"USD/shares"})];
    history.researchAndDevelopment=[annual("researchAndDevelopment",900,{start:"2025-10-01"})];
    const quality = assessAccountingQuality(history,retrievedAt,now);
    const missing = quality.unavailable.map(r=>r.metric);
    expect(missing).toEqual(expect.arrayContaining(["freeCashFlowMargin","returnOnEquity","annualDilutedEpsGrowth","researchIntensity"]));
  });
  it("uses standalone comparable quarter EPS and no facts after retrieval", () => {
    const history = sample();
    history.dilutedEps = [
      annual("dilutedEps",1.5,{unit:"USD/shares",form:"10-Q",start:"2026-07-01",end:"2026-09-30",filed:"2026-10-30"}),
      annual("dilutedEps",1,{unit:"USD/shares",form:"10-Q",start:"2025-07-01",end:"2025-09-30",filed:"2026-10-30"}),
      annual("dilutedEps",8,{unit:"USD/shares",form:"10-Q",start:"2026-01-01",end:"2026-09-30",filed:"2026-11-01"}),
      annual("dilutedEps",999,{unit:"USD/shares",form:"10-Q",start:"2026-07-01",end:"2026-09-30",filed:"2026-11-29"}),
    ];
    const result = assessAccountingQuality(history,retrievedAt,new Date("2026-11-29T12:00:00Z"));
    expect(result.observations.find(row=>row.metric==="quarterlyDilutedEpsGrowth")).toMatchObject({
      value:50,periodStart:"2026-07-01",periodEnd:"2026-09-30",filed:"2026-10-30",
    });
    expect(result.unavailable.some(row=>row.metric==="annualDilutedEpsGrowth")).toBe(true);
  });
  it("withholds conflicting latest facts and zero or negative comparison bases",()=>{
    const history=sample();
    history.netIncome.push(annual("netIncome",500));
    history.dilutedEps=[annual("dilutedEps",2,{unit:"USD/shares"}),prior("dilutedEps",-1,{unit:"USD/shares"})];
    history.stockholdersEquity=[balance("stockholdersEquity",-100,"2025-12-31"),balance("stockholdersEquity",400,"2024-12-31")];
    const quality = assessAccountingQuality(history,retrievedAt,now);
    expect(quality.unavailable.map(x=>x.metric)).toEqual(expect.arrayContaining(["annualDilutedEpsGrowth","returnOnEquity","returnOnAssets","operatingCashConversion"]));
  });
  it("reports explicit coverage, historical caveats and no observations after stale retrieval",()=>{
    expect(assessAccountingQuality({},retrievedAt,now)).toMatchObject({status:"unavailable",observations:[]});
    expect(assessAccountingQuality(sample(),"2020-01-01",now)).toMatchObject({status:"unavailable",observations:[]});
    expect(assessAccountingQuality(sample(),retrievedAt,now).cautions.join(" ")).toMatch(/split/i);
  });
  it("attaches the evidence without changing industrial score weights or the score input coverage",()=>{
    const result = (history:Record<string,SecFinancialFact[]>) => assessFundamentals("TEST",{
      status:"ok",source:"SEC",symbol:"TEST",company:"Test",cik:"0000000001",retrievedAt,history,facts:[],ratios:[],filings:[],
    },null,now);
    const base=sample(), richer=result(base), lessRich=result({...base,stockBasedCompensation:[],dilutedEps:[],stockholdersEquity:[]});
    expect(richer.accountingQuality?.observations.some(r=>r.metric==="returnOnEquity")).toBe(true);
    expect(richer.financialScore).toBe(lessRich.financialScore);
    expect(richer.coverage).toBe(lessRich.coverage);
    expect(richer.cautions.join(" ")).toMatch(/split/i);
  });
});
