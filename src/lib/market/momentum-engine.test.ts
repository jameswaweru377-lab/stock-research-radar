import { describe, expect, it } from "vitest";
import { assessMomentum, DEFAULT_MOMENTUM_THRESHOLDS, type MomentumBar, type MomentumInput } from "./momentum-engine";

function barsFromChanges(changes: number[], start = 10): MomentumBar[] {
  let close = start;
  return changes.map((change, index) => {
    const open = close;
    close *= 1 + change;
    return {
      timestamp: new Date(Date.UTC(2026, 10, 30, 14, 30 + index)).toISOString(),
      open, high: Math.max(open, close) * 1.0005,
      low: Math.min(open, close) * 0.9995, close, volume: 1_000,
    };
  });
}
function baseInput(changes: number[]): MomentumInput {
  const bars = barsFromChanges(changes);
  const sessionCumulativeVolume = bars.reduce((sum, bar) => sum + bar.volume, 0);
  const sessionCumulativeTypicalDollarVolume = bars.reduce((sum, bar) => sum + ((bar.high + bar.low + bar.close) / 3) * bar.volume, 0);
  return {
    symbol: "TEST",
    bars,
    sessionStartTimestamp: bars[0].timestamp,
    sessionCumulativeVolume,
    sessionCumulativeTypicalDollarVolume,
    sameTimeOfDayMedianVolume: 20_000,
    averageDailyDollarVolume: 2_000_000,
    liquidityCoverage: "consolidated",
    spreadBps: 20,
  };
}
describe("deterministic intraday momentum assessment", () => {
  it("returns insufficient data before five complete one-minute intervals exist", () => {
    const result = assessMomentum(baseInput(Array(5).fill(0.002)));
    expect(result.stage).toBe("insufficient-data");
    expect(result.score).toBeNull();
    expect(result.eligible).toBe(false);
  });

  it("can flag unusual activity after six session minutes without waiting an hour", () => {
    const input = baseInput(Array(6).fill(0.002));
    input.sameTimeOfDayMedianVolume = 2_000;
    const result = assessMomentum(input);
    expect(result.features?.return15m).toBeNull();
    expect(result.features?.return60m).toBeNull();
    expect(result.stage).toBe("unusual-activity");
    expect(result.eligible).toBe(true);
  });

  it("uses cumulative full-session totals when the feature window is rolling", () => {
    const input = baseInput(Array(61).fill(0.001));
    input.sessionStartTimestamp = new Date(Date.parse(input.sessionStartTimestamp) - 60 * 60_000).toISOString();
    input.bars = input.bars.map(bar => ({
      ...bar,
      timestamp: new Date(Date.parse(bar.timestamp) + 60 * 60_000).toISOString(),
    }));
    const recentVolume = input.bars.reduce((sum, bar) => sum + bar.volume, 0);
    const recentDollarVolume = input.bars.reduce((sum, bar) => sum + ((bar.high + bar.low + bar.close) / 3) * bar.volume, 0);
    input.sessionCumulativeVolume = recentVolume + 60_000;
    input.sessionCumulativeTypicalDollarVolume = recentDollarVolume + 60_000 * 9;
    input.sameTimeOfDayMedianVolume = 40_000;
    const result = assessMomentum(input);
    expect(result.features).not.toBeNull();
    expect(result.features?.vwap).toBeCloseTo(input.sessionCumulativeTypicalDollarVolume / input.sessionCumulativeVolume);
    expect(result.features?.relativeVolume).toBeCloseTo(input.sessionCumulativeVolume / 40_000);
  });

  it("rejects cumulative session totals that are smaller than the supplied rolling bars", () => {
    const input = baseInput(Array(61).fill(0.001));
    input.sessionCumulativeVolume = 1;
    const result = assessMomentum(input);
    expect(result.features).toBeNull();
    expect(result.stage).toBe("insufficient-data");
  });

  it("calculates explainable features and bounded score components", () => {
    const result = assessMomentum(baseInput(Array(61).fill(0.001)));
    expect(result.features?.return1m).toBeCloseTo(0.001);
    expect(result.features?.relativeVolume).toBeCloseTo(3.05);
    expect(result.features?.chartSignal).toBeDefined();
    expect(result.reasons.some(reason => reason.includes("Shared chart structure analysis"))).toBe(true);
    expect(result.score).not.toBeNull();
    expect(result.score!).toBeGreaterThanOrEqual(0);
    expect(result.score!).toBeLessThanOrEqual(100);
    expect(Object.values(result.components!).every(value => value >= 0 && value <= 25)).toBe(true);
  });

  it("flags low liquidity and wide spreads instead of promoting a risky candidate", () => {
    const input = baseInput(Array(61).fill(0.002));
    input.averageDailyDollarVolume = 100_000;
    input.spreadBps = 250;
    const result = assessMomentum(input);
    expect(result.eligible).toBe(false);
    expect(result.riskFlags).toContain("low-dollar-volume");
    expect(result.riskFlags).toContain("wide-spread");
    expect(result.stage).toBe("insufficient-data");
  });

  it("does not produce a live signal when bars are unordered", () => {
    const input = baseInput(Array(61).fill(0.001));
    input.bars[20].timestamp = input.bars[19].timestamp;
    const result = assessMomentum(input);
    expect(result.stage).toBe("insufficient-data");
    expect(result.features).toBeNull();
  });

  it("does not exclude a small-cap candidate solely because single-venue volume understates liquidity", () => {
    const input = baseInput(Array(61).fill(0.002));
    input.averageDailyDollarVolume = 100_000;
    input.liquidityCoverage = "single-venue";
    const result = assessMomentum(input);
    expect(result.eligible).toBe(true);
    expect(result.riskFlags).toContain("low-dollar-volume");
    expect(result.riskFlags).toContain("liquidity-estimate-incomplete");
  });

  it("keeps candidates visible when quote spread is unavailable and flags the unknown", () => {
    const input = baseInput(Array(61).fill(0.002));
    input.spreadBps = null;
    const result = assessMomentum(input);
    expect(result.eligible).toBe(true);
    expect(result.riskFlags).toContain("spread-unavailable");
    expect(result.riskFlags).not.toContain("wide-spread");
  });

  it("keeps fast-moving candidates visible while flagging extreme hourly volatility", () => {
    const changes = Array(60).fill(0);
    changes.push(0.21);
    const result = assessMomentum(baseInput(changes));
    expect(result.riskFlags).toContain("high-volatility");
    expect(result.eligible).toBe(true);
    expect(result.stage).toBe("overextended");
  });

  it("marks a verified supplied halt or stale-data flag as ineligible", () => {
    const input = baseInput(Array(61).fill(0.001));
    input.riskEvidence = { halted: true };
    const result = assessMomentum(input);
    expect(result.eligible).toBe(false);
    expect(result.riskFlags).toContain("halted");
  });

  it("rejects gaps in minute bars rather than mislabelling multi-minute returns", () => {
    const input = baseInput(Array(61).fill(0.001));
    input.bars[30].timestamp = new Date(Date.parse(input.bars[30].timestamp) + 60_000).toISOString();
    const result = assessMomentum(input);
    expect(result.stage).toBe("insufficient-data");
    expect(result.features).toBeNull();
  });

  it("requires the first bar to align with the declared regular-session open", () => {
    const input = baseInput(Array(61).fill(0.001));
    input.sessionStartTimestamp = new Date(Date.parse(input.sessionStartTimestamp) + 60_000).toISOString();
    expect(assessMomentum(input).features).toBeNull();
  });

  it("uses explicit default thresholds without changing them during assessment", () => {
    const before = { ...DEFAULT_MOMENTUM_THRESHOLDS };
    assessMomentum(baseInput(Array(61).fill(0.001)));
    expect(DEFAULT_MOMENTUM_THRESHOLDS).toEqual(before);
  });
});

it("includes the last minute in chart analysis when its close time is known",()=>{
 const input=baseInput(Array(61).fill(.001));
 const last=input.bars.at(-1)!;
 const completed=assessMomentum({...input,observedAt:new Date(Date.parse(last.timestamp)+60_000).toISOString()});
 const forming=assessMomentum({...input,observedAt:new Date(Date.parse(last.timestamp)+30_000).toISOString()});
 expect(completed.features?.chartSignal?.asOf).toBe(last.timestamp);
 expect(forming.features?.chartSignal?.asOf).toBe(input.bars.at(-2)!.timestamp);
});

it("reuses supplied session history for technical evidence without changing momentum ranking",()=>{
 const input=baseInput(Array(90).fill(.001));
 const original=assessMomentum(input);
 const result=assessMomentum({...input,observedAt:new Date(Date.parse(input.bars.at(-1)!.timestamp)+60_000).toISOString(),technicalBars:input.bars,technicalFeed:"iex"});
 expect(result.score).toBe(original.score);
 expect(result.features?.technicalSignal?.asOf).toBe(input.bars.at(-1)!.timestamp);
 expect(result.features?.technicalSignal?.timeframes.fifteenMinute).toBe("bullish");
});
