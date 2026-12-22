import { describe, expect, it } from "vitest";
import { phaseYardsticks } from "./lifecycle-yardsticks";
import type { PhaseYear } from "./lifecycle-phase";
import type { SecFinancialFact } from "./types";

const now = new Date("2026-06-01T00:00:00Z");
const fact = (metric: string, value: number, extra: Partial<SecFinancialFact> = {}): SecFinancialFact => ({ metric, label: metric, taxonomy: "us-gaap", tag: metric, unit: "USD", value,
  start: "2025-01-01", end: "2025-12-31", filed: "2026-02-20", form: "10-K", fiscalYear: 2025, fiscalPeriod: "FY", accession: null, frame: null, sourceUrl: "https://www.sec.gov/", ...extra });
const shares = fact("sharesOutstanding", 100, { tag: "EntityCommonStockSharesOutstanding", unit: "shares", start: null, end: "2026-01-31" });
const year: PhaseYear = { end: "2025-12-31", revenue: 500, operatingIncome: 100, operatingCashFlow: 120, capex: 20, dividends: 30, buybacks: 20, acquisitions: 0 };
const history = { sharesOutstanding: [shares], netIncome: [fact("netIncome", 80)], stockholdersEquity: [fact("stockholdersEquity", 400, { start: null })], cashAndEquivalents: [fact("cashAndEquivalents", 60, { start: null })] };
const byId = (list: ReturnType<typeof phaseYardsticks>) => Object.fromEntries(list.map(y => [y.id, y]));

describe("phase yardsticks", () => {
  it("computes each phase's measures from market value = price × shares", () => {
    // Price 10 × 100 shares = 1,000 market value.
    expect(byId(phaseYardsticks("hyper-growth", year, 30, history, 10, now)).ps.value).toBe(2);
    const ret = byId(phaseYardsticks("capital-return", year, 2, history, 10, now));
    expect(ret.pe.value).toBe(12.5);
    expect(ret.fcfYield.value).toBe(10);
    expect(ret.shareholderYield.value).toBe(5);
    expect(byId(phaseYardsticks("operating-leverage", year, 8, history, 10, now)).poi.value).toBe(10);
    expect(byId(phaseYardsticks("decline", year, -5, history, 10, now)).pb.value).toBe(2.5);
  });
  it("says why a measure is unavailable instead of showing zero", () => {
    expect(byId(phaseYardsticks("hyper-growth", year, 30, history, null, now)).ps).toMatchObject({ value: null, note: "No dated share price." });
    expect(byId(phaseYardsticks("hyper-growth", year, 30, {}, 10, now)).ps.note).toMatch(/No common share count/);
    expect(byId(phaseYardsticks("capital-return", year, 2, { ...history, netIncome: [fact("netIncome", -5)] }, 10, now)).pe.note).toMatch(/Not meaningful/);
    expect(byId(phaseYardsticks("capital-return", { ...year, buybacks: null }, 2, history, 10, now)).shareholderYield.value).toBeNull();
  });
  it("ignores a share count older than 180 days", () => {
    const old = { ...history, sharesOutstanding: [{ ...shares, end: "2025-06-30" }] };
    expect(byId(phaseYardsticks("hyper-growth", year, 30, old, 10, now)).ps.value).toBeNull();
  });
  it("estimates a startup's cash runway only when it burns cash", () => {
    const burning = { ...year, revenue: 5, operatingCashFlow: -24 };
    expect(byId(phaseYardsticks("startup", burning, null, history, 10, now)).runway.value).toBe(30);
    expect(byId(phaseYardsticks("startup", year, null, history, 10, now)).runway.value).toBeNull();
    expect(byId(phaseYardsticks("startup", burning, null, history, 10, now)).ps.note).toMatch(/rough guide/);
  });
  it("uses the latest four quarters when they end after the annual report", () => {
    const q = (start: string, end: string, value: number) => fact("revenue", value, { start, end, filed: end, form: "10-Q", fiscalPeriod: "Q" });
    const revenue = [fact("revenue", 500), q("2025-01-01", "2025-03-31", 100), q("2025-04-01", "2025-06-30", 120), q("2025-07-01", "2025-09-30", 130),
      q("2026-01-01", "2026-03-31", 200)];
    // Fourth quarter 500 - 350 = 150, so the latest four quarters are 120 + 130 + 150 + 200 = 600.
    const ps = byId(phaseYardsticks("hyper-growth", year, 30, { ...history, revenue }, 10, now, 3)).ps;
    expect(ps.value).toBeCloseTo(1000 / 600);
    expect(ps.note).toBe("Market value over revenue for the 4 quarters to 2026-03-31.");
    expect(byId(phaseYardsticks("hyper-growth", year, 30, { ...history, revenue }, 10, now, 3)).growth.note).toBe("Average yearly growth over the last 3 fiscal years, to 2025-12-31.");
  });
});
