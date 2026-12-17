import { describe, expect, it } from "vitest";
import { againstPeers, marginsAndGrowth, yearRange } from "./stock-extras";

describe("yearRange", () => {
  const bars = Array.from({ length: 300 }, (_, i) => ({ high: 100 + i, low: 90 + i }));
  it("uses the last 252 bars and places the price", () => {
    const r = yearRange(bars, 250)!;
    expect(r.low).toBe(138); expect(r.high).toBe(399); expect(r.days).toBe(252);
    expect(r.at).toBeCloseTo((250 - 138) / (399 - 138) * 100);
  });
  it("gives nothing for too little history or no price", () => {
    expect(yearRange(bars.slice(0, 5), 100)).toBeNull();
    expect(yearRange(bars, null)).toBeNull();
  });
  it("keeps the marker inside the bar", () => expect(yearRange(bars, 1000)!.at).toBe(100));
});

describe("marginsAndGrowth", () => {
  it("compares the newest period with the one before", () => {
    const m = marginsAndGrowth([{ date: "2025", revenue: 100, netIncome: 10 }, { date: "2026", revenue: 120, netIncome: 30 }])!;
    expect(m.growth).toBeCloseTo(20); expect(m.margin).toBeCloseTo(25); expect(m.profitGrowth).toBeCloseTo(200);
  });
  it("does not invent figures", () => {
    expect(marginsAndGrowth([])).toBeNull();
    expect(marginsAndGrowth([{ date: "2026" }])).toBeNull();
    expect(marginsAndGrowth([{ date: "2026", revenue: 50 }])).toBeNull();
  });
});

describe("againstPeers", () => {
  it("finds the middle and the count that moved less", () => {
    const r = againstPeers(2, [1, 3, -1, 0, null])!;
    expect(r.median).toBe(0.5); expect(r.ahead).toBe(3); expect(r.of).toBe(4); expect(r.gap).toBeCloseTo(1.5);
  });
  it("needs at least three peers", () => expect(againstPeers(1, [1, 2])).toBeNull());
});
