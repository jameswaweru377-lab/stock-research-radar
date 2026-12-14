import { describe, expect, it } from "vitest";
import { parseMarketQuery, screenMarket, type ScreenRow } from "./market-screener";

const row = (symbol: string, change: number | null, exchange = "Nasdaq"): ScreenRow => ({
  symbol, exchange, cik: "0000000001", name: symbol + " Inc.", status: change === null ? "unavailable" : "ok",
  latestClose: change === null ? null : 20, returnPercent: change, relativePercentPoints: null,
  retrievedAt: null, reason: null,
});

describe("dividend and latest-quarter screens", () => {
  const base = { fiscalYear: "CY2025", revenue: null, netIncome: null, freeCashFlow: null, revenueGrowth: null, netMargin: null, fcfMargin: null,
    roe: null, liabilitiesToEquity: null, currentRatio: null, marketCap: null, pe: null, ps: null, pfcf: null };
  const make = (symbol: string, extra: Partial<NonNullable<ScreenRow["fundamentals"]>>): ScreenRow => ({ ...row(symbol, 1), fundamentals: { ...base, ...extra } });
  it("lists steady dividend payers by yield and leaves out stretched payouts", () => {
    const rows = [make("HIGH", { dividendYield: 5, payoutRatio: 60 }), make("STRETCH", { dividendYield: 8, payoutRatio: 140 }),
      make("LOW", { dividendYield: 1, payoutRatio: 20 }), make("MID", { dividendYield: 3, payoutRatio: 45 }), make("NONE", {})];
    expect(screenMarket(rows, parseMarketQuery({ list: "dividend" })).rows.map(r => r.symbol)).toEqual(["HIGH", "MID"]);
    expect(parseMarketQuery({ list: "dividend" }).view).toBe("dividends");
  });
  it("lists companies growing this quarter", () => {
    const rows = [make("FAST", { quarterRevenueGrowth: 30, quarterEarningsGrowth: 10 }), make("SHRINK", { quarterRevenueGrowth: 30, quarterEarningsGrowth: -5 }),
      make("SLOW", { quarterRevenueGrowth: 5, quarterEarningsGrowth: 50 })];
    expect(screenMarket(rows, parseMarketQuery({ list: "quarter-growth" })).rows.map(r => r.symbol)).toEqual(["FAST"]);
  });
});
