import { describe, expect, it } from "vitest";
import { parseMarketQuery, screenMarket, type ScreenRow } from "./market-screener";
import { dailyMarketMetrics } from "./market-table-metrics";
import type { TechnicalBar } from "./technical";

const row = (symbol: string, change: number | null, exchange = "Nasdaq"): ScreenRow => ({
  symbol, exchange, cik: "0000000001", name: symbol + " Inc.", status: change === null ? "unavailable" : "ok",
  latestClose: change === null ? null : 20, returnPercent: change, relativePercentPoints: null,
  retrievedAt: null, reason: null,
});
describe("US market screening", () => {
  it("searches the entire listing universe including unavailable quotes", () => {
    const rows = [row("AAPL", 1), row("MU", null), row("XYZ", -1, "NYSE")];
    expect(screenMarket(rows, parseMarketQuery({ q: "mu" })).rows.map(r => r.symbol)).toEqual(["MU"]);
    expect(screenMarket(rows, parseMarketQuery({ exchange: "NYSE" })).rows.map(r => r.symbol)).toEqual(["XYZ"]);
  });
  it("ranks movers and keeps absent observations below valid numbers", () => {
    const rows = [row("A", -1), row("B", -6), row("C", null), row("D", 3)];
    expect(screenMarket(rows, parseMarketQuery({ list: "losers" })).rows.map(r => r.symbol)).toEqual(["B","A"]);
    expect(screenMarket(rows, parseMarketQuery({ sort: "change", dir: "asc" })).rows.map(r => r.symbol))
      .toEqual(["B","A","D","C"]);
  });
  it("does not populate extended hours with regular-session values", () => {
    const query = parseMarketQuery({ list: "after-active", fromView: "overview", fromList: "all" });
    expect(query.view).toBe("hours");
    expect(screenMarket([row("A", 10)], query).total).toBe(0);
  });
  it("paginates after sorting and clamps out-of-range requests", () => {
    const rows = Array.from({ length: 115 }, (_, i) => row("T" + String(i).padStart(3, "0"), i));
    expect(screenMarket(rows, parseMarketQuery({ page: "999" }))).toMatchObject({ total: 115, page: 3, pages: 3 });
    expect(screenMarket(rows, parseMarketQuery({ page: "2" })).rows[0].symbol).toBe("T050");
  });
});

it("uses aligned completed observations for volume, returns and technicals", () => {
  const bars: TechnicalBar[] = [];
  for (let day = 1; day <= 29; day++) {
    const d = new Date(Date.UTC(2026, 8, day));
    if ([0, 6].includes(d.getUTCDay())) continue;
    const close = 20 + day % 7 + day;
    bars.push({ date: d.toISOString().slice(0, 10), close, open: close, high: close + 1, low: close - 1, volume: 1000 });
  }
  bars.at(-1)!.volume = 2000;
  const asOf = "2026-10-01T17:30:00Z";
  const result = dailyMarketMetrics(bars, bars, asOf, bars[0].date, undefined);
  expect(result).toMatchObject({ volume: 2000, relativeVolume: 2, monthReturn: null, beta20: 1 });
  expect(result.weekReturn).toBeGreaterThan(0);
  expect(result.rsi).not.toBeNull();
  const missing = dailyMarketMetrics(bars.filter((_, i) => i !== bars.length - 3), bars, asOf, undefined, undefined);
  expect(missing).toMatchObject({ relativeVolume: null, rsi: null, beta20: null });
});
