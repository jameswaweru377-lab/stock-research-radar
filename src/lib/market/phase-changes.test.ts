import { describe, expect, it } from "vitest";
import { phaseChanges, validPhaseChanges } from "./phase-changes";
import type { SecFundamentals, SecFundamentalsFile } from "./sec-fundamentals";

const none = [null, null, null];
const lever = { revenue: [1330, 1200, 1100, 1000], operatingIncome: [239.4, 192, 132, 100], operatingCashFlow: [200, 180, 160], capex: [20, 20, 20], dividendsPaid: none, buybacks: none, acquisitions: none };
const falling = { revenue: [800, 900, 1000, 1100], operatingIncome: [40, 90, 120, 150], operatingCashFlow: [60, 100, 130], capex: [20, 20, 20], dividendsPaid: none, buybacks: none, acquisitions: none };
const facts = (years: typeof lever): SecFundamentals => ({ revenue: years.revenue[0], revenuePrior: years.revenue[1], netIncome: 10, operatingCashFlow: 50, capex: 10, dilutedShares: 5, assets: 1, liabilities: 1, equity: 1, currentAssets: 1, currentLiabilities: 1, years } as SecFundamentals);
const file = (at: string, byTicker: Record<string, SecFundamentals>, checks: SecFundamentalsFile["checks"] = {}): SecFundamentalsFile => ({ version: 1, fetchedAt: at, fiscalYear: "CY2025", byTicker, checks } as SecFundamentalsFile);

describe("weekly phase changes", () => {
  it("lists only companies whose labelled phase moved, skipping held-back rows", () => {
    const before = file("2026-12-07T00:00:00Z", { A: facts(lever), B: facts(lever), C: facts(lever) });
    const after = file("2026-12-14T00:00:00Z", { A: facts(falling), B: facts(lever), C: facts(falling), D: facts(falling) }, { C: { verdict: "likely-error" } } as unknown as SecFundamentalsFile["checks"]);
    const changes = phaseChanges(before, after);
    expect(changes).toEqual([{ symbol: "A", from: "operating-leverage", to: "decline", reason: expect.stringContaining("Revenue changed") }]);
    expect(validPhaseChanges({ version: 1, fetchedAt: after.fetchedAt, previousFetchedAt: before.fetchedAt, fiscalYear: "CY2025", previousFiscalYear: "CY2025", changes })).toBe(true);
    expect(validPhaseChanges({ version: 1, changes })).toBe(false);
  });
});
