import { describe, expect, it } from "vitest";
import { annualFacts, discountedValue, fairValue } from "./fair-value";
import type { SecFinancialFact } from "./types";

const fact = (metric: string, end: string, value: number, { unit = "USD", start, filed }: { unit?: string; start?: string | null; filed?: string } = {}): SecFinancialFact => ({
  metric, label: metric, taxonomy: "us-gaap", tag: metric, unit, value, start: start === undefined ? String(Number(end.slice(0, 4)) - 1) + end.slice(4, 8) + String(Number(end.slice(8)) + 1).padStart(2, "0") : start,
  end, filed: filed ?? String(Number(end.slice(0, 4)) + 1) + "-02-20", form: "10-K", fiscalYear: null, fiscalPeriod: "FY", accession: null, frame: null, sourceUrl: "https://www.sec.gov/",
});
const years = ["2025-12-30", "2024-12-30", "2023-12-30", "2022-12-30"];
const history = (over: Record<string, SecFinancialFact[]> = {}) => ({
  operatingCashFlow: years.slice(0, 3).map(e => fact("operatingCashFlow", e, 130)),
  capitalExpenditures: years.slice(0, 3).map(e => fact("capitalExpenditures", e, 30)),
  weightedDilutedShares: [fact("weightedDilutedShares", years[0], 100, { unit: "shares" })],
  debt: [fact("debt", years[0], 200, { start: null })],
  cashAndEquivalents: [fact("cashAndEquivalents", years[0], 50, { start: null })],
  revenue: [fact("revenue", years[0], 1331), fact("revenue", years[1], 1210), fact("revenue", years[2], 1100), fact("revenue", years[3], 1000)],
  ...over,
});

describe("cash-flow fair value", () => {
  it("discounts five years and a terminal value", () => {
    expect(discountedValue(100, 0, 0.1, 0)).toBeCloseTo(1000, 6);
  });
  it("builds bear, base and bull values per share from reported annual facts", () => {
    const model = fairValue(history(), 20, "2026-12-04");
    expect(model.status).toBe("ok");
    if (model.status !== "ok") return;
    expect(model.baseFcf).toBe(100);
    expect(model.netDebt).toBe(150);
    expect(model.growthBasis).toContain("10% a year over 3 years");
    const [bear, base, bull] = model.scenarios;
    expect(base).toMatchObject({ growth: 10, discount: 10 });
    expect(base.perShare).toBeCloseTo((discountedValue(100, 0.1, 0.1) - 150) / 100, 1);
    expect(bear.perShare).toBeLessThan(base.perShare);
    expect(bull.perShare).toBeGreaterThan(base.perShare);
    expect(model.baseVsPrice).toBeCloseTo((base.perShare / 20 - 1) * 100, 1);
  });
  it("uses the latest filing for a restated year and ignores quarters", () => {
    const rows = [fact("operatingCashFlow", years[0], 120), fact("operatingCashFlow", years[0], 140, { filed: "2026-08-01" }), fact("operatingCashFlow", "2026-09-30", 999, { start: "2026-07-01", filed: "2026-11-01" })];
    expect(annualFacts({ operatingCashFlow: rows }, "operatingCashFlow", "USD", "2026-12-04").map(f => f.value)).toEqual([140]);
  });
  it("stays unavailable rather than guessing", () => {
    expect(fairValue(history({ capitalExpenditures: [] }), 20, "2026-12-04")).toMatchObject({ status: "unavailable" });
    expect(fairValue(history({ debt: [] }), 20, "2026-12-04")).toMatchObject({ status: "unavailable", reason: expect.stringContaining("debt") });
    expect(fairValue(history({ capitalExpenditures: years.slice(0, 3).map(e => fact("capitalExpenditures", e, 200)) }), 20, "2026-12-04")).toMatchObject({ status: "unavailable", reason: expect.stringContaining("not positive") });
    expect(fairValue(history(), 20, "2028-12-04")).toMatchObject({ status: "unavailable", reason: expect.stringContaining("18 months") });
    expect(fairValue(history({ debt: [fact("debt", years[0], 1e6, { start: null })] }), 20, "2026-12-04")).toMatchObject({ status: "unavailable", reason: expect.stringContaining("Net debt") });
  });
});
