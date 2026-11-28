import { describe, expect, it } from "vitest";
import { calculateTechnicals, type TechnicalBar } from "./technical";

const provenance = { source: "Alpaca IEX daily", retrievedAt: "2026-11-29T06:00:00Z", stale: false, sessionAligned: true };
function bars(count: number, closeAt: (i: number) => number): TechnicalBar[] {
  const result: TechnicalBar[] = [];
  for (let t = Date.parse("2025-01-01"); result.length < count; t += 86_400_000) {
    const day = new Date(t);
    if ([0, 6].includes(day.getUTCDay())) continue;
    const close = closeAt(result.length);
    result.push({ date: day.toISOString().slice(0, 10), open: close, high: close + 2, low: close - 2, close, volume: 100 });
  }
  return result;
}
describe("completed daily technical indicators", () => {
  it("produces known Wilder and EMA results for a linear trend", () => {
    const data = bars(210, i => 100 + i);
    const result = calculateTechnicals(data, provenance);
    expect(result.status).toBe("ok");
    expect(result.asOf).toBe(data.at(-1)!.date);
    expect(result.retrievedAt).toBe(provenance.retrievedAt);
    expect(result.observations).toBe(210);
    expect(result.rsi14).toBe(100);
    expect(result.macdLine).toBeCloseTo(7, 8);
    expect(result.macdSignal).toBeCloseTo(7, 8);
    expect(result.macdHistogram).toBeCloseTo(0, 8);
    expect(result.atr14).toBeCloseTo(4);
    expect(result.atrPercent).toBeCloseTo(4 / 309 * 100);
    expect(result.support20).toBe(288);
    expect(result.resistance20).toBe(311);
    expect(result.relativeVolume).toBe(1);
    expect(result.trend).toBe("uptrend");
  });
  it("uses Wilder smoothing, prior-close gaps and excludes latest volume from its own baseline", () => {
    const data = bars(16, i => i <= 14 ? 100 + i : 104);
    data[15] = { ...data[15], volume: 200 };
    const result = calculateTechnicals(data, provenance);
    // Initial average gain 1, loss 0; then loss 10.
    expect(result.rsi14).toBeCloseTo(100 - 100 / (1 + 13 / 10));
    expect(result.atr14).toBeCloseTo((4 * 13 + 12) / 14);
    expect(result.macdLine).toBeNull();
    expect(result.relativeVolume).toBeNull();
    expect(result.trend).toBe("unavailable");
    expect(result.status).toBe("partial");
    const vol = bars(21, () => 100);
    vol[20].volume = 200;
    expect(calculateTechnicals(vol, provenance).relativeVolume).toBe(2);
  });
  it("aligns the MACD signal only after nine eligible MACD observations", () => {
    const history = bars(34, i => 100 + i + (i === 33 ? 13 : 0));
    const beforeSignal = calculateTechnicals(history.slice(0, 33), provenance);
    expect(beforeSignal.macdLine).toBeCloseTo(7, 8);
    expect(beforeSignal.macdSignal).toBeNull();
    expect(beforeSignal.macdHistogram).toBeNull();
    const afterSignal = calculateTechnicals(history, provenance);
    const spikeDifference = 13 * (2 / 13 - 2 / 27);
    expect(afterSignal.macdLine).toBeCloseTo(7 + spikeDifference, 8);
    expect(afterSignal.macdSignal).toBeCloseTo(7 + spikeDifference / 9, 8);
    expect(afterSignal.macdHistogram).toBeCloseTo(spikeDifference * 8 / 9, 8);
  });
  it("handles flat, falling prices and zero-volume baselines without invented values", () => {
    expect(calculateTechnicals(bars(40, () => 100), provenance)).toMatchObject({ rsi14: 50, macdLine: 0, macdSignal: 0, macdHistogram: 0 });
    expect(calculateTechnicals(bars(210, i => 500 - i), provenance)).toMatchObject({ rsi14: 0, trend: "downtrend" });
    const zero = bars(25, () => 100).map(bar => ({ ...bar, volume: 0 }));
    expect(calculateTechnicals(zero, provenance).relativeVolume).toBeNull();
  });
  it("marks incomplete and stale evidence, rejects invalid input or unordered dates", () => {
    const data = bars(210, i => 100 + i);
    expect(calculateTechnicals(data, { ...provenance, stale: true }).status).toBe("stale");
    expect(calculateTechnicals(data, { ...provenance, sessionAligned: false }).status).toBe("partial");
    expect(calculateTechnicals(data.slice(0, 5), provenance)).toMatchObject({ status: "unavailable", rsi14: null, atr14: null, support20: null });
    expect(calculateTechnicals([{ ...data[0], high: 0 }, ...data.slice(1)], provenance).status).toBe("unavailable");
    expect(calculateTechnicals([data[1], data[0]], provenance).status).toBe("unavailable");
    expect(calculateTechnicals(bars(281, i => 100 + i), provenance).status).toBe("unavailable");
    expect(calculateTechnicals(data, { ...provenance, retrievedAt: data.at(-1)!.date + "T22:00:00Z" }).status).toBe("unavailable");
  });
  it("does not fabricate indicators across large unexplained date gaps", () => {
    const data = bars(40, () => 100);
    const recent = data.slice(-4);
    const result = calculateTechnicals([...data.slice(0, 10), ...recent], provenance);
    expect(result.observations).toBe(4);
    expect(result.rsi14).toBeNull();
    expect(result.macdLine).toBeNull();
  });
});
