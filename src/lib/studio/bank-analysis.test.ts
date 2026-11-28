import { describe, expect, it } from "vitest";
import { extractFinancialFactHistory } from "../sec/normalize";
import type { SecResearchResult } from "../sec/service";
import type { SecCompanyFactsPayload, SecFiling } from "../sec/types";
import { deriveBankAnalysis, deriveFilingDiligence } from "./bank-analysis";

const now = new Date("2026-11-28T12:00:00Z");
const row = { end: "2026-09-30", filed: "2026-10-30", form: "10-Q", accn: "0000019617-26-000001" };
const annual: SecFiling = { form: "10-K", filed: "2026-02-20", reportDate: "2025-12-31", accession: "0000019617-26-000002", description: "Annual report", url: "https://www.sec.gov/Archives/edgar/data/19617/000001961726000002/jpm.htm" };
const quarterly: SecFiling = { form: "10-Q", filed: row.filed, reportDate: row.end, accession: row.accn, description: "Quarterly report", url: "https://www.sec.gov/Archives/edgar/data/19617/000001961726000001/jpm.htm" };

function sec(facts: SecCompanyFactsPayload["facts"], overrides: Partial<Extract<SecResearchResult, {status:"ok"}>> = {}): SecResearchResult {
  return { status: "ok", source: "SEC EDGAR Company Facts and Submissions", symbol: "JPM", company: "Synthetic test issuer", cik: "0000019617",
    retrievedAt: "2026-11-28T10:00:00Z", history: extractFinancialFactHistory({cik:19617, entityName:"Synthetic test issuer", facts}),
    facts: [], ratios: [], filings: [annual, quarterly], ...overrides };
}
const byId = (evidence: ReturnType<typeof deriveBankAnalysis>) => Object.fromEntries(evidence.metrics.map(metric => [metric.id, metric]));

describe("reported bank evidence", () => {
  it("provides direct standardized capital, credit and funding observations, with filing dates and exact tags", () => {
    const result = deriveBankAnalysis("JPM", sec({"us-gaap": {
      CommonEquityTierOneCapitalRatio: {units: {pure: [{...row,val:0.135}]}},
      TierOneRiskBasedCapitalRatio: {units: {pure: [{...row,val:0.15}]}},
      Deposits: {units: {USD: [{...row,val:2000000}]}},
      AllowanceForCreditLossesFinancingReceivables: {units: {USD: [{...row,val:10000}]}},
      ProvisionForCreditLosses: {units: {USD: [{...row,start:"2026-07-01",val:500}]}},
      InterestIncomeExpenseNet: {units: {USD: [{...row,start:"2026-07-01",val:80000}]}},
    }}), now);
    const metrics = byId(result);
    expect(metrics.cet1).toMatchObject({value:13.5, unit:"percent", status:"reported", periodEnd:row.end, filed:row.filed, sourceUrl: expect.stringContaining("000001961726000001"), tag:"CommonEquityTierOneCapitalRatio"});
    expect(metrics.deposits).toMatchObject({value:2000000,status:"reported",unit:"USD"});
    expect(metrics.creditAllowance).toMatchObject({value:10000,status:"reported"});
    expect(metrics.creditProvision).toMatchObject({value:500,periodStart:"2026-07-01",periodEnd:row.end});
    expect(metrics.netInterestIncome).toMatchObject({value:80000,periodStart:"2026-07-01"});
    expect(result.assessment).toBe("Not scored");
    expect(result.status).toBe("partial");
  });

  it("never derives regulatory ratios from equity/assets or assumes missing credit and deposit facts are zero", () => {
    const result = deriveBankAnalysis("JPM", sec({"us-gaap":{
      Assets: {units:{USD:[{...row,val:10000}]}}, StockholdersEquity: {units:{USD:[{...row,val:1000}]}},
      Liabilities: {units:{USD:[{...row,val:9000}]}}, NetCashProvidedByUsedInOperatingActivities:{units:{USD:[{...row,start:"2026-07-01",val:200}]}}
    }}),now);
    expect(result.status).toBe("unavailable");
    expect(result.metrics.every(metric=>metric.value===null && metric.status==="unavailable")).toBe(true);
    expect(result.limitations.join(" ")).toMatch(/not.*score|no.*score/i);
  });

  it("rejects ambiguous ratio units, percentages greater than one, custom tags, future and obsolete filings", () => {
    const result = deriveBankAnalysis("JPM", sec({
      "us-gaap": {
        CommonEquityTierOneCapitalRatio: {units:{USD:[{...row,val:0.12}],pure:[{...row,val:13}]}},
        TierOneRiskBasedCapitalRatio: {units:{pure:[{...row,val:0.2,filed:"2026-12-01"}]}},
        Deposits: {units:{USD:[{...row,val:100,end:"2020-01-01",filed:"2020-02-10"}]}},
        AllowanceForCreditLossesFinancingReceivables: {units:{USD:[{...row,val:-30}]}},
      },
      custom: { TotalRiskBasedCapitalRatio: {units:{pure:[{...row,val:0.3}]}} },
    }),now);
    expect(result.metrics.every(metric=>metric.value===null)).toBe(true);
    expect(result.status).toBe("unavailable");
  });

  it("keeps valid zero credit provision and negative reversal instead of treating them as absent", () => {
    const zero = deriveBankAnalysis("JPM",sec({"us-gaap": {ProvisionForCreditLosses:{units:{USD:[{...row,start:"2026-07-01",val:0}]}}}}),now);
    const negative = deriveBankAnalysis("JPM",sec({"us-gaap": {ProvisionForCreditLosses:{units:{USD:[{...row,start:"2026-07-01",val:-10}]}}}}),now);
    expect(byId(zero).creditProvision.value).toBe(0);
    expect(byId(negative).creditProvision.value).toBe(-10);
  });

  it("fails closed for retrieval staleness, issuer mismatch and provider failure", () => {
    const facts = {"us-gaap":{Deposits:{units:{USD:[{...row,val:100}]}}}};
    expect(deriveBankAnalysis("JPM",sec(facts,{retrievedAt:"2026-10-28T09:00:00Z"}),now).status).toBe("unavailable");
    expect(deriveBankAnalysis("AAPL",sec(facts),now).status).toBe("unavailable");
    expect(deriveBankAnalysis("JPM",{status:"error",reason:"internal secret"},now).reason).not.toContain("secret");
  });
});

describe("sector-specific filing diligence", () => {
  it("links real annual and quarterly filing metadata without asserting their contents", () => {
    const diligence = deriveFilingDiligence("Financials","Diversified banks",sec({}),now);
    expect(diligence.status).toBe("available");
    expect(diligence.filings.map(f=>f.url)).toEqual([annual.url,quarterly.url]);
    expect(diligence.topics.join(" ")).toMatch(/capital.*credit|credit.*capital/i);
    expect(diligence.reason).toMatch(/not.*reviewed|not.*parsed/i);
  });

  it("selects latest amendment and filters future, unsafe, mismatched and stale filenames", () => {
    const amended: SecFiling = {...annual,form:"10-K/A",filed:"2026-03-01",accession:"0000019617-26-000003",url:"https://www.sec.gov/Archives/edgar/data/19617/000001961726000003/jpm.htm"};
    const diligence = deriveFilingDiligence("Technology","Semiconductors",sec({}, {filings:[
      annual, amended, {...quarterly,url:"javascript:alert(1)"}, {...quarterly,filed:"2026-12-01"},
      {...quarterly,url:"https://www.sec.gov/Archives/edgar/data/123/000001961726000001/x.htm"},
      {...quarterly,reportDate:"2020-01-01",filed:"2020-02-01"}
    ]}),now);
    expect(diligence.filings.map(f=>f.url)).toEqual([amended.url]);
    expect(diligence.topics.join(" ")).toMatch(/demand|inventory/i);
    expect(deriveFilingDiligence("Healthcare","Biotechnology",{status:"unavailable",reason:"bad"},now)).toMatchObject({status:"unavailable",filings:[]});
  });
});
