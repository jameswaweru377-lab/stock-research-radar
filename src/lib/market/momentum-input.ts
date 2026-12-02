import type { MomentumInput, MomentumBar, MomentumRisk } from "./momentum-engine";
import type { MomentumBaseline } from "./momentum-baseline";

export type MomentumInputBuildResult =
  | { status: "ok"; input: MomentumInput }
  | { status: "unavailable"; reason: string };
type Options = {
  symbol: string;
  sessionStartTimestamp: string;
  sessionBars: MomentumBar[];
  barIntervalMinutes?: 1 | 5;
  sessionCumulativeVolume?: number;
  sessionCumulativeTypicalDollarVolume?: number;
  baseline: MomentumBaseline;
  now?: Date;
  maxBarAgeSeconds?: number;
  spreadBps?: number | null;
  floatShares?: number | null;
  riskEvidence?: Partial<Record<Exclude<MomentumRisk, "low-price" | "low-dollar-volume" | "liquidity-estimate-incomplete" | "wide-spread" | "spread-unavailable" | "high-volatility" | "low-float">, boolean>>;
};
const unavailable = (reason: string): MomentumInputBuildResult => ({ status: "unavailable", reason });
const validBar = (bar: MomentumBar) => {
  const values = [bar.open, bar.high, bar.low, bar.close, bar.volume];
  return typeof bar.timestamp === "string" && Number.isFinite(Date.parse(bar.timestamp)) &&
    values.every(Number.isFinite) && bar.open > 0 && bar.high > 0 && bar.low > 0 &&
    bar.close > 0 && Number.isSafeInteger(bar.volume) && bar.volume > 0 &&
    bar.low <= Math.min(bar.open, bar.close) && bar.high >= Math.max(bar.open, bar.close) && bar.low <= bar.high;
};

/** Converts current-session bars and prior-session baselines into a bounded engine input. */
export function buildMomentumInput(options: Options): MomentumInputBuildResult {
  const now = options.now ?? new Date();
  const intervalMinutes = options.barIntervalMinutes ?? 1;
  const intervalMs = intervalMinutes * 60_000;
  const maxAge = options.maxBarAgeSeconds ?? (intervalMinutes === 1 ? 120 : 600);
  const symbol = options.symbol.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol) || !Number.isFinite(now.valueOf()) ||
      !(intervalMinutes === 1 || intervalMinutes === 5) || !Number.isSafeInteger(maxAge) || maxAge < 30 || maxAge > 1800) return unavailable("Invalid symbol, clock or bar freshness limit.");
  if (!options.baseline || options.baseline.status !== "ok" ||
      options.baseline.sameTimeOfDayMedianVolume === null || options.baseline.sameTimeOfDayMedianVolume <= 0 ||
      options.baseline.averageDailyDollarVolume === null || options.baseline.averageDailyDollarVolume <= 0) {
    return unavailable("A validated same-time-of-day volume and daily dollar-volume baseline is required.");
  }
  const sessionStart = Date.parse(options.sessionStartTimestamp);
  if (!Number.isFinite(sessionStart) || new Date(sessionStart).toISOString().slice(0, 10) !== options.sessionStartTimestamp.slice(0, 10) ||
      !Array.isArray(options.sessionBars) || options.sessionBars.length < 6) return unavailable("At least six regular-session bars are required.");
  let previousTimestamp = -Infinity;
  let cumulativeVolume = 0;
  let cumulativeTypicalDollarVolume = 0;
  for (const bar of options.sessionBars) {
    if (!validBar(bar)) return unavailable("Session history contains an invalid OHLCV bar.");
    const timestamp = Date.parse(bar.timestamp);
    if (timestamp < sessionStart || timestamp > now.valueOf() + 30_000 || timestamp <= previousTimestamp || (timestamp - sessionStart) % intervalMs !== 0 ||
        new Date(timestamp).toISOString().slice(0, 10) !== options.sessionStartTimestamp.slice(0, 10)) {
      return unavailable("Session bars are unordered, outside the declared session or future-dated.");
    }
    previousTimestamp = timestamp;
    cumulativeVolume += bar.volume;
    cumulativeTypicalDollarVolume += ((bar.high + bar.low + bar.close) / 3) * bar.volume;
  }
  const latest = options.sessionBars[options.sessionBars.length - 1];
  const ageSeconds = (now.valueOf() - Date.parse(latest.timestamp)) / 1000;
  if (ageSeconds < -30 || ageSeconds > maxAge) return unavailable("The latest IEX minute bar is stale.");
  const tail: MomentumBar[] = [latest];
  const maxTailBars = Math.floor(60 / intervalMinutes) + 1;
  for (let i = options.sessionBars.length - 2; i >= 0 && tail.length < maxTailBars; i--) {
    const current = Date.parse(tail[0].timestamp);
    const prior = Date.parse(options.sessionBars[i].timestamp);
    if (current - prior !== intervalMs) break;
    tail.unshift(options.sessionBars[i]);
  }
  if (tail.length < 6) return unavailable("Fewer than six consecutive " + intervalMinutes + "-minute bars are available for this symbol.");
  const finalCumulativeVolume = options.sessionCumulativeVolume ?? cumulativeVolume;
  const finalCumulativeTypicalDollarVolume = options.sessionCumulativeTypicalDollarVolume ?? cumulativeTypicalDollarVolume;
  if (!Number.isSafeInteger(finalCumulativeVolume) || finalCumulativeVolume <= 0 || !Number.isFinite(finalCumulativeTypicalDollarVolume) || finalCumulativeTypicalDollarVolume <= 0 ||
      finalCumulativeVolume < tail.reduce((sum, bar) => sum + bar.volume, 0)) return unavailable("Current-session cumulative volume and VWAP inputs are invalid.");
  return {
    status: "ok",
    input: {
      symbol,
      bars: tail,
      barIntervalMinutes: intervalMinutes,
      asOfTimestamp: now.toISOString(),
      sessionStartTimestamp: options.sessionStartTimestamp,
      sessionCumulativeVolume: finalCumulativeVolume,
      sessionCumulativeTypicalDollarVolume: finalCumulativeTypicalDollarVolume,
      sessionVwapSource: options.sessionCumulativeTypicalDollarVolume === undefined ? "bars" : "snapshot",
      sameTimeOfDayMedianVolume: options.baseline.sameTimeOfDayMedianVolume,
      averageDailyDollarVolume: options.baseline.averageDailyDollarVolume,
      liquidityCoverage: options.baseline.liquidityCoverage,
      spreadBps: options.spreadBps ?? null,
      ...(options.floatShares == null ? {} : { floatShares: options.floatShares }),
      ...(options.riskEvidence ? { riskEvidence: options.riskEvidence } : {}),
    },
  };
}
