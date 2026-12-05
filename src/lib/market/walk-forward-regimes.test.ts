import { describe, expect, it } from "vitest";
import type { ChartBar } from "./chart-intervals";
import { historicalProxyRegimes } from "./walk-forward-regimes";

function proxyBars(slope: number): ChartBar[] {
 const bars: ChartBar[] = [];
 for (let day = 1; bars.length < 70; day++) {
  const timestamp = new Date(Date.UTC(2025, 0, day, 5));
  if (timestamp.getUTCDay() === 0 || timestamp.getUTCDay() === 6) continue;
  const close = 100 + slope * bars.length;
  bars.push({ timestamp: timestamp.toISOString(), open: close, high: close + .10, low: close - .10, close, volume: 10000 });
 }
 return bars;
}

describe("historical SPY regimes", () => {
 it.each([[.20, "Bullish"], [-.20, "Bearish"], [0, "Sideways"]] as const)(
  "classifies daily direction with a slope of %s", (slope, expected) => {
   const bars = proxyBars(slope);
   expect(historicalProxyRegimes(bars).get(bars[65].timestamp.slice(0,10))).toMatchObject({
    Trend: expected, Volatility: "Low", Volume: "Typical",
   });
  },
 );
 it("uses volume through the signal date and excludes the possibly forming bar", () => {
  const bars = proxyBars(0);
  const signalDate = bars[65].timestamp.slice(0, 10);
  const nextDate = bars[66].timestamp.slice(0, 10);
  bars[65].volume = 15_000;
  bars[66].volume = 6_000;
  const regimes = historicalProxyRegimes(bars);
  expect(regimes.get(signalDate)?.Volume).toBe("High");
  expect(regimes.get(nextDate)?.Volume).toBe("Low");
  expect(regimes.has(bars.at(-1)!.timestamp.slice(0, 10))).toBe(false);
  bars[66].close = 1_000;
  expect(historicalProxyRegimes(bars).get(signalDate)).toEqual(regimes.get(signalDate));
 });
});
