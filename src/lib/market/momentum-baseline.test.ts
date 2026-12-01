import { describe, expect, it } from "vitest";
import { computeMomentumBaseline, type HistoricalMomentumSession, type HistoricalDailyBar } from "./momentum-baseline";
import type { MomentumBar } from "./momentum-engine";

function makeSession(day: number, volumePerMinute: number): HistoricalMomentumSession {
  const start = new Date(Date.UTC(2026, 10, day, 14, 30));
  const bars: MomentumBar[] = Array.from({ length: 11 }, (_, minute) => ({
    timestamp: new Date(start.valueOf() + minute * 60_000).toISOString(),
    open: 10, high: 10.1, low: 9.9, close: 10, volume: volumePerMinute,
  }));
  return { sessionDate: "2026-11-" + String(day).padStart(2, "0"), sessionStartTimestamp: start.toISOString(), bars };
}
function makeDaily(day: number, volume: number): HistoricalDailyBar {
  return { sessionDate: "2026-11-" + String(day).padStart(2, "0"), close: 10, volume, vwap: 10 };
}

describe("same-time-of-day momentum baselines", () => {
  it("uses the median cumulative volume at the same minute across prior sessions", () => {
    const history = [100, 200, 300, 400, 500].map((volume, index) => makeSession(20 + index, volume));
    const daily = [1_000, 2_000, 3_000, 4_000, 5_000].map((volume, index) => makeDaily(20 + index, volume));
    const result = computeMomentumBaseline("2026-11-30", 5, history, daily);
    expect(result.status).toBe("ok");
    expect(result.sameTimeOfDayMedianVolume).toBe(1_800);
    expect(result.averageDailyDollarVolume).toBe(30_000);
    expect(result.volumeSampleSessions).toBe(5);
    expect(result.liquidityCoverage).toBe("single-venue");
  });

  it("does not include volume after the requested minute or current-session observations", () => {
    const history = [100, 200, 300, 400, 500].map((volume, index) => makeSession(20 + index, volume));
    history.push(makeSession(30, 99_999));
    const daily = [1_000, 2_000, 3_000, 4_000, 5_000].map((volume, index) => makeDaily(20 + index, volume));
    daily.push(makeDaily(30, 99_999));
    const result = computeMomentumBaseline("2026-11-30", 5, history, daily);
    expect(result.sameTimeOfDayMedianVolume).toBe(1_800);
    expect(result.averageDailyDollarVolume).toBe(30_000);
  });

  it("requires enough valid prior sessions and daily observations", () => {
    const history = [100, 200, 300, 400].map((volume, index) => makeSession(20 + index, volume));
    const daily = [1_000, 2_000, 3_000, 4_000].map((volume, index) => makeDaily(20 + index, volume));
    const result = computeMomentumBaseline("2026-11-30", 5, history, daily);
    expect(result.status).toBe("unavailable");
    expect(result.sameTimeOfDayMedianVolume).toBeNull();
  });

  it("ignores malformed and duplicate-minute session data", () => {
    const history = [100, 200, 300, 400, 500].map((volume, index) => makeSession(20 + index, volume));
    history[0].bars[1].timestamp = history[0].bars[0].timestamp;
    const daily = [1_000, 2_000, 3_000, 4_000, 5_000].map((volume, index) => makeDaily(20 + index, volume));
    const result = computeMomentumBaseline("2026-11-30", 5, history, daily);
    expect(result.status).toBe("unavailable");
  });

  it("rejects invalid minute indices and malformed current dates", () => {
    expect(computeMomentumBaseline("2026-11-30", 390, [], []).status).toBe("unavailable");
    expect(computeMomentumBaseline("not-a-date", 5, [], []).status).toBe("unavailable");
  });
});
