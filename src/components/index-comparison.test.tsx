import { describe, expect, it } from "vitest";
import { comparisonRows, comparisonSentence } from "./index-comparison";
import type { ChartBar } from "../lib/market/chart-intervals";

const series = (n: number, close: (i: number) => number): ChartBar[] => Array.from({ length: n }, (_, i) => {
  const c = close(i); return { timestamp: new Date(Date.UTC(2025, 0, 1) + i * 86400000).toISOString(), open: c, high: c, low: c, close: c, volume: 1 };
});

describe("returns against the S&P 500 and Nasdaq 100", () => {
  it("measures every series over the same trading days", () => {
    const stock = series(300, i => 100 + i), spy = series(300, () => 50), qqq = series(300, i => 10 + i / 10);
    const rows = comparisonRows(stock, [spy, qqq]);
    expect(rows.map(r => r.label)).toEqual(["1 month", "3 months", "6 months", "1 year"]);
    expect(rows[0].stock).toBeCloseTo((399 / 378 - 1) * 100);
    expect(rows[0].benchmarks[0]).toBe(0);
    expect(rows[3].benchmarks[1]).toBeCloseTo((39.9 / 14.7 - 1) * 100);
  });
  it("skips days a benchmark lacks and leaves too-short windows empty", () => {
    const stock = series(100, i => 100 + i), spy = series(100, () => 50).filter((_, i) => i !== 98), qqq = series(100, () => 20);
    const rows = comparisonRows(stock, [spy, qqq]);
    expect(rows[0].stock).toBeCloseTo((199 / 177 - 1) * 100);
    expect(rows[2]).toMatchObject({ stock: null, benchmarks: [null, null] });
  });
  it("says how far ahead or behind the S&P 500 the stock is over the longest window", () => {
    const rows = comparisonRows(series(300, i => 100 + i), [series(300, () => 50), series(300, () => 20)]);
    expect(comparisonSentence("NVDA", rows)).toMatch(/^NVDA is \d+\.\d{2} percentage points ahead of the S&P 500 over 1 year\.$/);
    expect(comparisonSentence("NVDA", comparisonRows(series(10, i => i + 1), [series(10, () => 1), series(10, () => 1)]))).toBeNull();
  });
});
