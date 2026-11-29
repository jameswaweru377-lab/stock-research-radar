import { describe, expect, it } from "vitest";
import type { SecFinancialFact } from "../sec/types";
import type { SecResearchResult } from "../sec/service";
import { assessFundamentals } from "./fundamentals";

const now = new Date("2026-11-28T12:00:00Z");
const end = "2025-12-31";
const start = "2025-01-01";
const priorStart = "2024-01-01";
const priorEnd = "2024-12-31";
const recent = "2026-09-30";

function fact(metric: string, value: number, overrides: Partial<SecFinancialFact> = {}): SecFinancialFact {
  return {
    metric, label: metric, taxonomy: "us-gaap", tag: metric, unit: "USD", value,
    start, end, filed: "2026-02-15", form: "10-K", fiscalYear: 2025, fiscalPeriod: "FY",
    accession: null, frame: null, sourceUrl: "https://www.sec.gov/", ...overrides,
  };
}

function previous(metric: string, value: number): SecFinancialFact {
  // The current-year filing also restates the previous year's full-year fact.
  return fact(metric, value, { start: priorStart, end: priorEnd });
}

function balance(metric: string, value: number, overrides: Partial<SecFinancialFact> = {}) {
  return fact(metric, value, {
    start: null, end: recent, form: "10-Q", filed: "2026-10-25",
    fiscalYear: 2026, fiscalPeriod: "Q3", ...overrides,
  });
}

function sample(): Record<string, SecFinancialFact[]> {
  return {
    revenue: [fact("revenue", 1000), previous("revenue", 800)],
    netIncome: [fact("netIncome", 150), previous("netIncome", 100)],
    operatingCashFlow: [fact("operatingCashFlow", 180)],
    capitalExpenditures: [fact("capitalExpenditures", 60)],
    totalAssets: [balance("totalAssets", 1000)],
    totalLiabilities: [balance("totalLiabilities", 400)],
    debtCurrent: [balance("debtCurrent", 40, { tag: "DebtCurrent" })],
    debtNoncurrent: [balance("debtNoncurrent", 160, { tag: "DebtNoncurrent" })],
    sharesOutstanding: [balance("sharesOutstanding", 100, { unit: "shares", tag: "CommonStockSharesOutstanding" })],
  };
}

function sec(history: Record<string, SecFinancialFact[]>): SecResearchResult {
  return {
    status: "ok", source: "SEC EDGAR Company Facts and Submissions", symbol: "TEST", company: "Test company", cik: "0000000001",
    retrievedAt: "2026-11-28T11:00:00Z", history, facts: [], filings: [], ratios: [],
  };
}

describe("annual fundamental evidence", () => {
  it("calculates annual revenue and earnings growth, aligned free cash flow, true reported debt, and an annual P/E", () => {
    const result = assessFundamentals("TEST", sec(sample()), 30, now);
    expect(result).toMatchObject({
      symbol: "TEST", status: "ok", revenueGrowth: 25, profitGrowth: 50,
      freeCashFlow: 120, debtToAssets: 20, pe: 20,
      financialHealth: "Healthy", valuation: "Mid-range multiple",
      financialScore: 73, growthScore: 100, valuationScore: 65,
      coverage: 1, asOf: end, retrievedAt: "2026-11-28T11:00:00Z",
    });
    expect(result.reasons.some(x => x.includes("annual"))).toBe(true);
    expect(result.reasons.join(" ")).toContain(recent);
    expect(result.cautions.join(" ")).toMatch(/not.*(TTM|trailing)/i);
  });

  it("does not annualize a quarter or compare the latest annual revenue with a different income period", () => {
    const history = sample();
    history.revenue.unshift(fact("revenue", 999999, {
      start: "2026-07-01", end: recent, form: "10-Q", filed: "2026-10-25",
    }));
    history.netIncome = [fact("netIncome", 500, {
      start: "2025-04-01", end: "2026-03-31", filed: "2026-05-01",
    }), ...history.netIncome];
    const result = assessFundamentals("TEST", sec(history), 30, now);
    expect(result.revenueGrowth).toBe(25);
    expect(result.profitGrowth).toBeNull();
    expect(result.freeCashFlow).toBe(120);
    expect(result.financialScore).toBeNull();
    expect(result.pe).toBeNull();
    expect(result.status).toBe("partial");
  });

  it("requires adjacent comparable years and excludes facts not yet filed", () => {
    const history = sample();
    history.revenue = [
      fact("revenue", 999999, { filed: "2027-01-01" }),
      fact("revenue", 1100),
      fact("revenue", 500, { start: "2023-01-01", end: "2023-12-31" }),
    ];
    expect(assessFundamentals("TEST", sec(history), 30, now).revenueGrowth).toBeNull();
  });

  it("uses the most recent available amendment for the same annual period", () => {
    const history = sample();
    history.revenue.unshift(fact("revenue", 1200, { filed: "2026-03-01", form: "10-K/A" }));
    expect(assessFundamentals("TEST", sec(history), 30, now).revenueGrowth).toBe(50);
  });

  it("does not guess an earnings growth rate, P/E, or full valuation score for loss-making businesses", () => {
    const history = sample();
    history.netIncome = [fact("netIncome", -50), previous("netIncome", -100)];
    const result = assessFundamentals("TEST", sec(history), 30, now);
    expect(result.profitGrowth).toBeNull();
    expect(result.growthScore).toBeNull();
    expect(result.pe).toBeNull();
    expect(result.valuation).toBe("Not meaningful");
    expect(result.valuationScore).toBeNull();
    expect(result.financialScore).toBeLessThan(60);
    expect(result.cautions.join(" ")).toMatch(/loss/i);
  });

  it("uses no denomination conversions and refuses misdated cash flow, stale shares and absent prices", () => {
    const history = sample();
    history.capitalExpenditures = [fact("capitalExpenditures", 50, { unit: "EUR" })];
    history.sharesOutstanding = [
      fact("sharesOutstanding", 100, { unit: "shares", start: null, end: "2025-12-31" }),
      balance("sharesOutstanding", 999, { unit: "USD" }),
    ];
    const result = assessFundamentals("TEST", sec(history), 30, now);
    expect(result.freeCashFlow).toBeNull();
    expect(result.financialScore).toBeNull();
    expect(result.pe).toBeNull();
    expect(result.status).toBe("partial");
    expect(result.coverage).toBeLessThan(1);
    for (const price of [null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(assessFundamentals("TEST", sec(sample()), price, now).pe).toBeNull();
    }
  });

  it("does not confuse total liabilities with borrowing or assume missing debt components are zero", () => {
    const history = sample();
    delete history.debtCurrent;
    const result = assessFundamentals("TEST", sec(history), 30, now);
    expect(result.debtToAssets).toBeNull();
    expect(result.financialScore).toBe(73);
    expect(result.reasons.join(" ")).toMatch(/liabilities.*assets/i);
    expect(result.cautions.join(" ")).toMatch(/debt.*unavailable/i);
  });

  it("only uses debt and assets values measured at the same balance-sheet date", () => {
    const history = sample();
    history.debtNoncurrent = [balance("debtNoncurrent", 160, { end: "2026-06-30", tag: "DebtNoncurrent" })];
    expect(assessFundamentals("TEST", sec(history), 30, now).debtToAssets).toBeNull();
  });

  it("fails closed when provider fails or full-year facts are stale or unreported", () => {
    const error = assessFundamentals("TEST", { status: "error", reason: "SEC unavailable" }, 30, now);
    expect(error).toMatchObject({ status: "unavailable", financialScore: null, growthScore: null, valuationScore: null,
      revenueGrowth: null, profitGrowth: null, freeCashFlow: null, debtToAssets: null, pe: null, coverage: 0 });
    const history = sample();
    const stale = new Date("2028-01-01");
    expect(assessFundamentals("TEST", sec(history), 30, stale).financialScore).toBeNull();
    expect(assessFundamentals("TEST", sec({}), 30, now).status).toBe("unavailable");
  });
});

it("uses directly reported same-quarter year-over-year growth, never cumulative nine-month data",()=>{
 const history=sample();
 const quarterly=(metric:string,value:number,prior=false)=>fact(metric,value,{form:"10-Q",start:prior?"2025-07-01":"2026-07-01",end:prior?"2025-09-30":"2026-09-30",filed:"2026-10-25"});
 history.revenue.push(quarterly("revenue",120),quarterly("revenue",100,true));
 history.netIncome.push(quarterly("netIncome",18),quarterly("netIncome",15,true));
 history.revenue.push(fact("revenue",1000,{form:"10-Q",start:"2026-01-01",end:"2026-09-30",filed:"2026-10-25"}));
 const result=assessFundamentals("TEST",sec(history),30,now);
 expect(result.quarterlyGrowth?.revenue).toBeCloseTo(20);
 expect(result.quarterlyGrowth?.earnings).toBeCloseTo(20);
 expect(result.quarterlyGrowth?.asOf).toBe("2026-09-30");
});

it("calculates approximate price to book only with positive aligned equity and share counts",()=>{
 const history=sample();
 history.stockholdersEquity=[balance("stockholdersEquity",600)];
 expect(assessFundamentals("TEST",sec(history),30,now).priceToBook).toMatchObject({multiple:5,equityAsOf:recent,sharesAsOf:recent});
 history.stockholdersEquity=[balance("stockholdersEquity",-600)];
 expect(assessFundamentals("TEST",sec(history),30,now).priceToBook).toBeUndefined();
});

it("reports a dated biotech cash-runway and valuation proxy without replacing the generic score",()=>{
 const history=sample();
 history.cashAndEquivalents=[balance("cashAndEquivalents",240)];
 history.operatingCashFlow=[fact("operatingCashFlow",-120)];
 const result=assessFundamentals("TEST",sec(history),30,now);
 expect(result.biotechValuation).toMatchObject({cash:240,cashAsOf:recent,annualOperatingCashFlow:-120,cashRunwayMonths:24,marketCapToCash:12.5,marketCapToAnnualRevenue:3});
 const positive=assessFundamentals("TEST",sec({...history,operatingCashFlow:[fact("operatingCashFlow",120)]}),30,now);
 expect(positive.biotechValuation?.cashRunwayMonths).toBeNull();
 const missing=assessFundamentals("TEST",sec(sample()),30,now);
 expect(missing.biotechValuation?.marketCapToCash).toBeNull();
});
