import type { MomentumInput, MomentumBar, MomentumRisk } from "./momentum-engine";
import type { MomentumBaseline } from "./momentum-baseline";

export type MomentumInputBuildResult =
  | { status: "ok"; input: MomentumInput }
  | { status: "unavailable"; reason: string };
type Options = {
  symbol: string;
  sessionStartTimestamp: string;
  sessionBars: MomentumBar[];
  baseline: MomentumBaseline;
  now?: Date;
  maxBarAgeSeconds?: number;
  sessionCumulativeVolume?: number;
  sessionCumulativeTypicalDollarVolume?: number;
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
  const maxAge = options.maxBarAgeSeconds ?? 120;
  const symbol = options.symbol.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol) || !Number.isFinite(now.valueOf()) ||
      !Number.isSafeInteger(maxAge) || maxAge < 30 || maxAge > 600) return unavailable("Invalid symbol, clock or bar freshness limit.");
  if (!options.baseline || options.baseline.status !== "ok" ||
      options.baseline.sameTimeOfDayMedianVolume === null || options.baseline.sameTimeOfDayMedianVolume <= 0 ||
      options.baseline.averageDailyDollarVolume === null || options.baseline.averageDailyDollarVolume <= 0) {
    return unavailable("A validated same-time-of-day volume and daily dollar-volume baseline is required.");
  }
  const sessionStart = Date.parse(options.sessionStartTimestamp);
  if (!Number.isFinite(sessionStart) || new Date(sessionStart).toISOString().slice(0, 10) !== options.sessionStartTimestamp.slice(0, 10) ||
      !Array.isArray(options.sessionBars) || options.sessionBars.length < 6) return unavailable("At least six regular-session minute bars are required.");
  let previousTimestamp = -Infinity;
  let windowVolume = 0;
  let windowTypicalDollarVolume = 0;
  for (const bar of options.sessionBars) {
    if (!validBar(bar)) return unavailable("Session history contains an invalid OHLCV bar.");
    const timestamp = Date.parse(bar.timestamp);
    if (timestamp < sessionStart || timestamp > now.valueOf() + 30_000 || timestamp <= previousTimestamp ||
        new Date(timestamp).toISOString().slice(0, 10) !== options.sessionStartTimestamp.slice(0, 10)) {
      return unavailable("Session bars are unordered, outside the declared session or future-dated.");
    }
    previousTimestamp = timestamp;
    windowVolume += bar.volume;
    windowTypicalDollarVolume += (bar.vwap ?? ((bar.high + bar.low + bar.close) / 3)) * bar.volume;
  }
  const cumulativeVolume = options.sessionCumulativeVolume ?? windowVolume;
  const cumulativeTypicalDollarVolume = options.sessionCumulativeTypicalDollarVolume ?? windowTypicalDollarVolume;
  if (!Number.isSafeInteger(cumulativeVolume) || cumulativeVolume < windowVolume || !Number.isFinite(cumulativeTypicalDollarVolume) || cumulativeTypicalDollarVolume < windowTypicalDollarVolume) {
    return unavailable("Provider session totals are missing or smaller than the recent bar window.");
  }
  const latest = options.sessionBars[options.sessionBars.length - 1];
  const ageSeconds = (now.valueOf() - Date.parse(latest.timestamp)) / 1000;
  if (ageSeconds < -30 || ageSeconds > maxAge) return unavailable("The latest IEX minute bar is stale.");
  const tail: MomentumBar[] = [latest];
  for (let i = options.sessionBars.length - 2; i >= 0 && tail.length < 61; i--) {
    const current = Date.parse(tail[0].timestamp);
    const prior = Date.parse(options.sessionBars[i].timestamp);
    if (current - prior !== 60_000) break;
    tail.unshift(options.sessionBars[i]);
  }
  if (tail.length < 6) return unavailable("Fewer than six consecutive one-minute bars are available for this symbol.");
  return {
    status: "ok",
    input: {
      symbol,
      bars: tail,
      sessionStartTimestamp: options.sessionStartTimestamp,
      sessionCumulativeVolume: cumulativeVolume,
      sessionCumulativeTypicalDollarVolume: cumulativeTypicalDollarVolume,
      sameTimeOfDayMedianVolume: options.baseline.sameTimeOfDayMedianVolume,
      averageDailyDollarVolume: options.baseline.averageDailyDollarVolume,
      liquidityCoverage: options.baseline.liquidityCoverage,
      spreadBps: options.spreadBps ?? null,
      ...(options.floatShares == null ? {} : { floatShares: options.floatShares }),
      ...(options.riskEvidence ? { riskEvidence: options.riskEvidence } : {}),
    },
  };
}
