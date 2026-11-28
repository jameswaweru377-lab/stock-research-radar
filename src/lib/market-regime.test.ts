import { describe, expect, it } from "vitest";
import { classifyMarketRegime, rankResearchUniverse, importAuthorizedAnalysisCsv } from "./market-regime";
import type { HistorySeries, HistoryBar } from "./history";

// Constructed observations are test-only, not market evidence.
const dates = Array.from({ length: 110 }, (_, i) => {
  const date = new Date(Date.UTC(2024, 0, 1 + Math.floor(i / 5) * 7 + i % 5));
  return date.toISOString().slice(0, 10);
});
function series(symbol: string, change: (i: number) => number = () => .005,
  range = .003, volume = 1_000_000): HistorySeries {
  let close = 100;
  const bars: HistoryBar[] = dates.map((date, i) => {
    const open = close;
    close *= 1 + change(i);
    return { date, open, close, high: Math.max(open, close) * (1 + range),
      low: Math.min(open, close) * (1 - range), volume };
  });
  return { metadata: { symbol, source: "Synthetic test observations", adjustment: "split-adjusted", currency: "USD" },
    importedAt: "2025-01-01T00:00:00Z", wasReordered: false, bars };
}

describe("measurable market proxy regimes", () => {
  it("recognizes bullish steady upward trend", () => {
    const result = classifyMarketRegime(series("TEST"));
    expect(result.regime).toBe("bullish");
    expect(result.metrics?.trendGap).toBeGreaterThan(.01);
    expect(result.metrics?.atr14Pct).toBeGreaterThan(0);
  });
  it("recognizes bearish noncrisis trend", () => {
    expect(classifyMarketRegime(series("TEST", () => -.002)).regime).toBe("bearish");
  });
  it("recognizes sideways observations", () => {
    expect(classifyMarketRegime(series("TEST", () => .0001)).regime).toBe("sideways");
  });
  it("recognizes high volatility", () => {
    expect(classifyMarketRegime(series("TEST", i => i % 2 ? -.03 : .03)).regime).toBe("high-volatility");
  });
  it("prioritizes crisis for severe drawdown", () => {
    expect(classifyMarketRegime(series("TEST", () => -.01)).regime).toBe("crisis");
  });
  it("returns unavailable for too few observations", () => {
    const value = series("TEST");
    value.bars = value.bars.slice(0, 60);
    expect(classifyMarketRegime(value).regime).toBe("insufficient-data");
  });
  it("returns unavailable for unadjusted or unknown price basis", () => {
    const value = series("TEST");
    value.metadata.adjustment = "unadjusted";
    expect(classifyMarketRegime(value).regime).toBe("insufficient-data");
    expect(classifyMarketRegime(value).reason).toMatch(/split-adjusted/);
    value.metadata.adjustment = "unknown";
    expect(classifyMarketRegime(value).metrics).toBeNull();
  });
  it("rejects missing fields and large gaps", () => {
    const value = series("TEST");
    value.bars[100].close = null;
    expect(classifyMarketRegime(value).metrics).toBeNull();
    const gap = series("TEST");
    gap.bars.splice(96, 6);
    expect(classifyMarketRegime(gap).reason).toMatch(/gap/i);
  });
  it("does not use future observations when evaluating a specified date", () => {
    const value = series("TEST");
    const asOf = value.bars[80].date;
    const before = classifyMarketRegime(value, asOf);
    for (const bar of value.bars.slice(81)) { bar.close = 999999; }
    expect(classifyMarketRegime(value, asOf)).toEqual(before);
  });
  it("does not use an earlier stale bar for a requested missing date", () => {
    const value = series("TEST");
    expect(classifyMarketRegime(value, "2024-06-08").metrics).toBeNull();
  });
});

describe("transparent rankings and submitted-universe breadth", () => {
  it("ranks eligible files by auditable components only", () => {
    const base = series("PROXY", () => .001);
    const better = series("FASTER", () => .004);
    const worse = series("SLOWER", () => -.001);
    const result = rankResearchUniverse(base, [worse, better], { universeDeclared: true });
    expect(result.ranked.map(r => r.symbol)).toEqual(["FASTER", "SLOWER"]);
    const row = result.ranked[0];
    expect(row.score).toBeCloseTo(Object.values(row.components).reduce((a,b) => a+b, 0), 8);
    expect(row.fundamentalsStatus).toBe("unavailable");
    expect(row.source).toBe("Synthetic test observations");
  });
  it("withholds breadth for a single asset or no explicit universe", () => {
    const base = series("PROXY");
    expect(rankResearchUniverse(base, [series("A")], { universeDeclared: true }).breadth.percentAboveSma50).toBeNull();
    expect(rankResearchUniverse(base, [series("A"), series("B"), series("C")]).breadth.percentAboveSma50).toBeNull();
  });
  it("computes breadth only for explicitly submitted comparable files", () => {
    const result = rankResearchUniverse(series("PROXY"),
      [series("A"), series("B", () => -.002), series("C")], { universeDeclared: true });
    expect(result.breadth.percentAboveSma50).toBeCloseTo(2/3);
    expect(result.breadth.comparable).toBe(3);
    expect(result.breadth.submitted).toBe(3);
  });
  it("excludes unadjusted and mismatching sessions and withholds breadth", () => {
    const base = series("PROXY");
    const missing = series("A");
    missing.bars.splice(83, 1);
    const unknown = series("B");
    unknown.metadata.adjustment = "unknown";
    const result = rankResearchUniverse(base, [missing, unknown, series("C")], { universeDeclared: true });
    expect(result.ranked.map(r => r.symbol)).toEqual(["C"]);
    expect(result.excluded.map(r => r.symbol)).toEqual(["A", "B"]);
    expect(result.breadth.percentAboveSma50).toBeNull();
  });
  it("excludes mismatched sources, duplicate symbols and benchmark as candidate", () => {
    const base = series("PROXY");
    const other = series("A");
    other.metadata.source = "Different provider";
    const result = rankResearchUniverse(base, [other, series("B"), series("B"), base]);
    expect(result.ranked).toHaveLength(0);
    expect(result.excluded).toHaveLength(4);
  });
  it("marks very illiquid observations ineligible for ranking", () => {
    const result = rankResearchUniverse(series("PROXY"), [series("ILLIQ", () => .001, .003, 20)]);
    expect(result.ranked).toHaveLength(0);
    expect(result.excluded[0].reason).toMatch(/liquidity/i);
  });
});

describe("local import authorization", () => {
  it("rejects missing authorization before parsing", () => {
    expect(() => importAuthorizedAnalysisCsv("date,close\n2024-01-02,10", {
      symbol: "TEST", source: "Invented test fixture", adjustment: "split-adjusted",
      currency: "USD", authorized: false,
    })).toThrow(/authorized/i);
  });
  it("retains declared provenance without asserting verification", () => {
    const imported = importAuthorizedAnalysisCsv("date,open,high,low,close,volume\n2024-01-02,10,11,9,10,1000", {
      symbol: "TEST", source: "Invented test fixture", adjustment: "split-adjusted",
      currency: "USD", authorized: true,
    }, "2025-01-01T00:00:00Z");
    expect(imported.metadata.source).toBe("Invented test fixture");
    expect(classifyMarketRegime(imported).metrics).toBeNull();
  });
});

describe("historical cutoff and browser empty state", () => {
  it("preserves the same rank if only later observations change", () => {
    const base = series("PROXY");
    const a = series("AAA", () => .004);
    const b = series("BBB", () => .002);
    const asOf = base.bars[80].date;
    const before = rankResearchUniverse(base, [a,b], { asOf });
    for (const row of a.bars.slice(81)) row.close = 999999;
    for (const row of b.bars.slice(81)) row.close = .001;
    for (const row of base.bars.slice(81)) row.close = 888888;
    expect(rankResearchUniverse(base, [a,b], { asOf })).toEqual(before);
  });
  it("initially renders no results without imported data", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { MarketAnalysis } = await import("../components/market-analysis");
    const markup = renderToStaticMarkup(createElement(MarketAnalysis));
    expect(markup).toContain("No files imported");
    expect(markup).toContain("Rankings unavailable");
    expect(markup).toContain("No upload");
  });
});
