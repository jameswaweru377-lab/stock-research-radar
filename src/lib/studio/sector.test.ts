import { describe, expect, it } from "vitest";
import type { CompanyResearch, FundamentalEvidence, PerformanceEvidence } from "./types";
import { deriveSectorContext } from "./sector";

const performance = (symbol: string, overrides: Partial<PerformanceEvidence> = {}): PerformanceEvidence => ({
  symbol, source: "Alpaca IEX daily", status: "ok", asOf: "2026-11-20", retrievedAt: "2026-11-21T00:00:00Z",
  adjustmentMethod: "split", reason: null, latestClose: 100,
  returns: { "1d": 0, "1w": 1, "1m": 2, "3m": 5, "6m": 10, "1y": 20 },
  points: [], sma20: 95, sma50: 90, sma200: 85, volatility: 20, relativeVolume: 1, ...overrides,
});

const fundamentals = (symbol: string, overrides: Partial<FundamentalEvidence> = {}): FundamentalEvidence => ({
  symbol, source: "SEC EDGAR Company Facts", status: "ok", asOf: "2025-12-31", retrievedAt: "2026-11-21T00:00:00Z",
  financialHealth: "Healthy", valuation: "Mid-range multiple", financialScore: 70, growthScore: 75, valuationScore: 65,
  revenueGrowth: 10, profitGrowth: 15, freeCashFlow: 5_000_000, debtToAssets: 20, pe: 25, reasons: [], cautions: [], coverage: 1,
  ...overrides,
});

const company = (symbol: string, sector = "Technology", industry = "Semiconductors", perf: Partial<PerformanceEvidence> = {}, fund: Partial<FundamentalEvidence> = {}): CompanyResearch => ({
  symbol, name: symbol, sector, industry, status: "researched", score: 70, reasons: [], cautions: [],
  performance: performance(symbol, perf), fundamentals: fundamentals(symbol, fund),
});

describe("tracked-sector and industry research context", () => {
  it("compares exact 1Y periods and broad sector context, not the entire sector or direct rivals", () => {
    const focal = company("NVDA");
    const result = deriveSectorContext(focal, [focal, company("PEER1", "technology", "semiconductors", { returns: { ...focal.performance.returns, "1y": 10 } }),
      company("PEER2", "Technology", "IT services", { returns: { ...focal.performance.returns, "1y": 0 } }),
      company("OTHER", "Healthcare"), company("STALE", "Technology", "Semiconductors", { status: "stale" })]);
    expect(result.sectorPeerCount).toBe(3);
    expect(result.industryPeerCount).toBe(2);
    expect(result.returnComparison).toMatchObject({ period: "1y", sampleCount: 2, asOf: "2026-11-20", companyReturn: 20, medianReturn: 5, relativeDifference: 15 });
    expect(result.limitations.join(" ")).toMatch(/tracked.*not.*sector-wide/i);
  });

  it("excludes invalid, missing, stale, partial, mismatched source and session returns", () => {
    const focal = company("NVDA");
    const badPeers = [
      company("STALE", undefined, undefined, { status: "stale" }),
      company("PARTIAL", undefined, undefined, { status: "partial" }),
      company("DATE", undefined, undefined, { asOf: "2026-11-19" }),
      company("SOURCE", undefined, undefined, { source: "Different feed" }),
      company("MISSING", undefined, undefined, { returns: { ...focal.performance.returns, "1y": null } }),
      company("NAN", undefined, undefined, { returns: { ...focal.performance.returns, "1y": NaN } }),
      company("BADSTAMP", undefined, undefined, { retrievedAt: "bad timestamp" }),
      company("NOSESSION", undefined, undefined, { asOf: null }),
      company("WRONGSYMBOL", undefined, undefined, { symbol: "NOTMATCH" }),
    ];
    const result = deriveSectorContext(focal, badPeers);
    expect(result.returnComparison).toMatchObject({ sampleCount: 0, medianReturn: null, relativeDifference: null });
    expect(deriveSectorContext({ ...focal, performance: { ...focal.performance, status: "stale" } }, [company("VALID")]).returnComparison)
      .toMatchObject({ sampleCount: 0, companyReturn: null, medianReturn: null, relativeDifference: null });
  });

  it("restricts revenue-growth and annual earnings-multiple comparison to matching industry and annual dates", () => {
    const focal = company("NVDA");
    const result = deriveSectorContext(focal, [
      company("PEER", undefined, undefined, {}, { pe: 15, revenueGrowth: 0 }),
      company("OUT", "Technology", "IT services", {}, { pe: 5, revenueGrowth: 80 }),
      company("DIFFFY", undefined, undefined, {}, { asOf: "2025-09-30", pe: 10, revenueGrowth: 60 }),
      company("OTHERFEED", undefined, undefined, {}, { source: "No match", pe: 9, revenueGrowth: 20 }),
      company("BAD", undefined, undefined, {}, { status: "unavailable", pe: 12, revenueGrowth: 60 }),
      company("NAN", undefined, undefined, {}, { pe: NaN, revenueGrowth: NaN }),
    ]);
    expect(result.valuationComparison).toMatchObject({ asOf: "2025-12-31", priceAsOf: "2026-11-20", sampleCount: 1, companyPe: 25, medianPe: 15 });
    expect(result.growthComparison).toMatchObject({ asOf: "2025-12-31", sampleCount: 1, companyRevenueGrowth: 10, medianRevenueGrowth: 0 });
  });

  it("excludes nonpositive, unassessed and session-mismatched P/E even when growth evidence is usable", () => {
    const focal = company("NVDA");
    const result = deriveSectorContext(focal, [
      company("LOSS", undefined, undefined, {}, { valuation: "Not meaningful", pe: -10 }),
      company("UNASSESSED", undefined, undefined, {}, { valuation: "Unassessed", pe: 15 }),
      company("MISSING", undefined, undefined, {}, { pe: null }),
      company("SESSION", undefined, undefined, { asOf: "2026-11-19" }, { pe: 30 }),
      company("ZERO", undefined, undefined, {}, { pe: 0 }),
    ]);
    expect(result.valuationComparison).toMatchObject({ sampleCount: 0, medianPe: null });
    expect(result.growthComparison.sampleCount).toBe(5);
  });

  it("does not compare P/E of broad biotech names with unknown clinical/commercial stages", () => {
    const focal = company("CGON", "Healthcare", "Biotechnology", {}, { valuation: "Not meaningful", pe: null, freeCashFlow: -10_000_000 });
    const result = deriveSectorContext(focal, [company("EXEL", "Healthcare", "Biotechnology"), company("MRNA", "Healthcare", "Biotechnology")]);
    expect(result.riskCategory).toBe("Biotechnology and clinical financing");
    expect(result.diligencePrompts.join(" ")).toMatch(/cash flow.*financing|financing.*cash flow/i);
    expect(result.diligencePrompts.join(" ")).toMatch(/bladder cancer|trial design/i);
    expect(result.valuationComparison).toMatchObject({ sampleCount: 0, companyPe: null, medianPe: null });
    expect(deriveSectorContext(company("EXEL", "Healthcare", "Biotechnology"), [company("MRNA", "Healthcare", "Biotechnology")]).valuationComparison.sampleCount).toBe(0);
  });

  it("gives general sector-specific due-diligence questions rather than claims", () => {
    const financial = deriveSectorContext(company("FIN", "Financials", "Banking"), []);
    expect(financial.riskCategory).toBe("Financial regulation and funding");
    expect(financial.diligencePrompts.join(" ")).toMatch(/capital|liquidity|regulation/i);
    const cyclical = deriveSectorContext(company("ANF", "Consumer discretionary", "Apparel retail"), []);
    expect(cyclical.riskCategory).toBe("Cyclical demand and margins");
    expect(cyclical.diligencePrompts.join(" ")).toMatch(/discounts|inventor/i);
  });

  it("never compares unknown sector or industry classifications or ambiguous duplicate symbols", () => {
    const focal = company("NVDA", "Unknown", "Unknown");
    expect(deriveSectorContext(focal, [company("PEER", "Unknown", "Unknown")])).toMatchObject({ sectorPeerCount: 0, industryPeerCount: 0 });
    const known = company("NVDA");
    expect(deriveSectorContext(known, [company("DUP"), company("DUP"), company("nvda"), company("VALID")])).toMatchObject({ sectorPeerCount: 1, industryPeerCount: 1 });
  });
});
