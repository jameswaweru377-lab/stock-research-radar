import { describe, expect, it } from "vitest";
import { calculateFinancialRatios, extractFinancialFactHistory } from "./normalize";
import type { SecCompanyFactsPayload, SecFinancialFact } from "./types";

function fact(metric: string, value: number, end = "2025-12-31", start: string | null = "2025-01-01"): SecFinancialFact {
  return { metric, label: metric, taxonomy: "us-gaap", tag: metric, unit: "USD", value, start, end,
    filed: "2026-02-01", form: "10-K", fiscalYear: 2025, fiscalPeriod: "FY",
    accession: "0000000001-26-000001", frame: null, sourceUrl: "https://www.sec.gov/" };
}
describe("fundamental history and ratios", () => {
  it("calculates margins only from aligned duration facts", () => {
    const ratios = calculateFinancialRatios({
      revenue: [fact("revenue", 1000)], grossProfit: [fact("grossProfit", 400)],
      operatingIncome: [fact("operatingIncome", 150)], netIncome: [fact("netIncome", 100)],
    });
    expect(ratios.map((r) => [r.metric, r.value])).toEqual([
      ["grossMargin", 40], ["operatingMargin", 15], ["netMargin", 10],
    ]);
  });
  it("does not mix different periods or currencies when calculating margins", () => {
    const ratios = calculateFinancialRatios({
      revenue: [fact("revenue", 1000)], netIncome: [{ ...fact("netIncome", 100), end: "2024-12-31" }],
    });
    expect(ratios).toEqual([]);
  });
  it("calculates balance sheet ratios at a matching period end", () => {
    const ratios = calculateFinancialRatios({
      currentAssets: [fact("currentAssets", 300, "2025-12-31", null)],
      currentLiabilities: [fact("currentLiabilities", 150, "2025-12-31", null)],
      totalLiabilities: [fact("totalLiabilities", 500, "2025-12-31", null)],
      stockholdersEquity: [fact("stockholdersEquity", 250, "2025-12-31", null)],
    });
    expect(ratios.find((r) => r.metric === "currentRatio")?.value).toBe(2);
    expect(ratios.find((r) => r.metric === "debtToEquity")?.value).toBe(2);
  });
  it("withholds ratios with nonpositive denominators", () => {
    expect(calculateFinancialRatios({
      revenue:[fact("revenue",-100)], netIncome:[fact("netIncome",30)],
      stockholdersEquity:[fact("stockholdersEquity",-10,"2025-12-31",null)],
      totalLiabilities:[fact("totalLiabilities",50,"2025-12-31",null)],
    })).toEqual([]);
  });
  it("separates instant balance facts from duration facts and preserves amended filing precedence", () => {
    const payload: SecCompanyFactsPayload = { cik: 1, entityName: "Test", facts: { "us-gaap": {
      Assets: { units: { USD: [
        { end: "2025-12-31", val: 900, form: "10-K", filed: "2026-01-20" },
        { end: "2025-12-31", val: 950, form: "10-K/A", filed: "2026-02-01" },
        { start: "2025-01-01", end: "2025-12-31", val: 1, form: "10-K", filed: "2026-02-02" },
      ] } },
      Revenues: { units: { USD: [
        { start: "2025-01-01", end: "2025-12-31", val: 1000, form: "10-K", filed: "2026-01-20" },
        { start: "2025-01-01", end: "2025-12-31", val: 1100, form: "10-K/A", filed: "2026-02-01" },
      ] } },
    } } };
    const history = extractFinancialFactHistory(payload);
    expect(history.totalAssets).toHaveLength(1);
    expect(history.totalAssets[0].value).toBe(950);
    expect(history.revenue[0].value).toBe(1100);
  });
});
