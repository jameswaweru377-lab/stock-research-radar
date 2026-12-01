import { describe, expect, it } from "vitest";
import { buildMomentumInput } from "./momentum-input";
import type { MomentumBar } from "./momentum-engine";
import type { MomentumBaseline } from "./momentum-baseline";

const start = new Date(Date.UTC(2026, 10, 30, 14, 30));
const baseline: MomentumBaseline = {
  status: "ok", reason: null, sameTimeOfDayMedianVolume: 50_000,
  averageDailyDollarVolume: 2_000_000, volumeSampleSessions: 5,
  dollarVolumeSampleSessions: 20, liquidityCoverage: "single-venue",
};
function makeBars(count: number): MomentumBar[] {
  let close = 10;
  return Array.from({ length: count }, (_, minute) => {
    const open = close;
    close *= 1.001;
    return {
      timestamp: new Date(start.valueOf() + minute * 60_000).toISOString(),
      open, high: close * 1.001, low: open * 0.999, close, volume: 1_000,
    };
  });
}
function build(bars: MomentumBar[], now = new Date(Date.parse(bars[bars.length - 1].timestamp) + 30_000)) {
  return buildMomentumInput({
    symbol: "TEST", sessionStartTimestamp: start.toISOString(),
    sessionBars: bars, baseline, now,
  });
}

describe("momentum input construction", () => {
  it("uses a rolling 61-bar feature window and full-session cumulative totals", () => {
    const bars = makeBars(100);
    const result = build(bars);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.input.bars).toHaveLength(61);
    expect(result.input.bars[0].timestamp).toBe(bars[39].timestamp);
    expect(result.input.sessionCumulativeVolume).toBe(100_000);
    expect(result.input.sameTimeOfDayMedianVolume).toBe(50_000);
    expect(result.input.liquidityCoverage).toBe("single-venue");
    expect(result.input.spreadBps).toBeNull();
  });

  it("rejects stale latest bars instead of treating old prices as live", () => {
    const bars = makeBars(10);
    const result = build(bars, new Date(Date.parse(bars[9].timestamp) + 300_000));
    expect(result.status).toBe("unavailable");
    if (result.status === "unavailable") expect(result.reason).toContain("stale");
  });

  it("requires six consecutive recent one-minute bars", () => {
    const bars = makeBars(10);
    for (let i = 8; i < bars.length; i++) bars[i].timestamp = new Date(Date.parse(bars[i].timestamp) + 60_000).toISOString();
    const result = build(bars);
    expect(result.status).toBe("unavailable");
    if (result.status === "unavailable") expect(result.reason).toContain("consecutive");
  });

  it("rejects a bar that precedes the declared regular-session open", () => {
    const bars = makeBars(10);
    bars[0].timestamp = new Date(start.valueOf() - 60_000).toISOString();
    const result = build(bars);
    expect(result.status).toBe("unavailable");
  });

  it("requires a validated historical baseline", () => {
    const result = buildMomentumInput({
      symbol: "TEST", sessionStartTimestamp: start.toISOString(), sessionBars: makeBars(10),
      baseline: { ...baseline, status: "unavailable", sameTimeOfDayMedianVolume: null },
      now: new Date(start.valueOf() + 10 * 60_000),
    });
    expect(result.status).toBe("unavailable");
  });
});
