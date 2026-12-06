import type { MomentumBar, LiquidityCoverage } from "./momentum-engine";

export type HistoricalMomentumSession = {
  sessionDate: string;
  sessionStartTimestamp: string;
  bars: MomentumBar[];
};
export type HistoricalDailyBar = {
  sessionDate: string;
  close: number;
  volume: number;
  vwap: number | null;
};
export type MomentumBaseline = {
  status: "ok" | "unavailable";
  reason: string | null;
  sameTimeOfDayMedianVolume: number | null;
  averageDailyDollarVolume: number | null;
  volumeSampleSessions: number;
  dollarVolumeSampleSessions: number;
  liquidityCoverage: LiquidityCoverage;
  priorDailyCloses?: {sessionDate:string;close:number}[];
};
type Options = { lookbackSessions?: number; minimumSamples?: number };
const unavailable = (reason: string): MomentumBaseline => ({
  status: "unavailable", reason, sameTimeOfDayMedianVolume: null, averageDailyDollarVolume: null,
  volumeSampleSessions: 0, dollarVolumeSampleSessions: 0, liquidityCoverage: "single-venue",
});
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (value: string) => DATE.test(value) && Number.isFinite(Date.parse(value + "T00:00:00Z")) &&
  new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const validBar = (bar: MomentumBar) => {
  const values = [bar.open, bar.high, bar.low, bar.close, bar.volume];
  return typeof bar.timestamp === "string" && Number.isFinite(Date.parse(bar.timestamp)) &&
    values.every(Number.isFinite) && bar.open > 0 && bar.high > 0 && bar.low > 0 &&
    bar.close > 0 && Number.isSafeInteger(bar.volume) && bar.volume > 0 &&
    bar.low <= Math.min(bar.open, bar.close) && bar.high >= Math.max(bar.open, bar.close) && bar.low <= bar.high;
};

/**
 * Builds a no-lookahead same-time-of-day baseline from prior IEX sessions.
 * The volume baseline compares cumulative venue volume at the same minute
 * after the regular-session open. Dollar volume is an average daily estimate
 * from the same partial-venue source and must be labelled single-venue.
 */
export function computeMomentumBaseline(
  currentSessionDate: string,
  currentMinuteIndex: number,
  history: HistoricalMomentumSession[],
  dailyBars: HistoricalDailyBar[],
  options: Options = {},
): MomentumBaseline {
  const lookback = options.lookbackSessions ?? 20;
  const minimum = options.minimumSamples ?? 5;
  if (!validDate(currentSessionDate) || !Number.isSafeInteger(currentMinuteIndex) || currentMinuteIndex < 0 || currentMinuteIndex > 389 ||
      !Number.isSafeInteger(lookback) || lookback < minimum || !Number.isSafeInteger(minimum) || minimum < 3 ||
      !Array.isArray(history) || !Array.isArray(dailyBars)) return unavailable("Invalid baseline inputs.");

  const volumeSamples: number[] = [];
  const sessions = [...history]
    .filter(session => validDate(session.sessionDate) && session.sessionDate < currentSessionDate)
    .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate))
    .slice(0, lookback);

  for (const session of sessions) {
    const start = Date.parse(session.sessionStartTimestamp);
    if (!Number.isFinite(start) || new Date(start).toISOString().slice(0, 10) !== session.sessionDate || !Array.isArray(session.bars) || !session.bars.length) continue;
    const seen = new Set<number>();
    let total = 0;
    let valid = true;
    for (const bar of session.bars) {
      if (!validBar(bar)) { valid = false; break; }
      const elapsed = Date.parse(bar.timestamp) - start;
      const minuteIndex = elapsed / 60_000;
      if (!Number.isInteger(minuteIndex) || minuteIndex < 0 || minuteIndex > 389 || seen.has(minuteIndex)) {
        valid = false; break;
      }
      seen.add(minuteIndex);
      if (minuteIndex <= currentMinuteIndex) total += bar.volume;
    }
    if (valid && Number.isFinite(total) && total > 0) volumeSamples.push(total);
  }

  const dollarSamples: number[] = [];
  const daily = [...dailyBars]
    .filter(bar => validDate(bar.sessionDate) && bar.sessionDate < currentSessionDate)
    .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate))
    .slice(0, lookback);
  for (const bar of daily) {
    if (!Number.isFinite(bar.close) || bar.close <= 0 || !Number.isSafeInteger(bar.volume) || bar.volume <= 0 ||
        (bar.vwap !== null && (!Number.isFinite(bar.vwap) || bar.vwap <= 0))) continue;
    const dailyDollarVolume = (bar.vwap ?? bar.close) * bar.volume;
    if (Number.isFinite(dailyDollarVolume) && dailyDollarVolume > 0) dollarSamples.push(dailyDollarVolume);
  }

  if (volumeSamples.length < minimum) return unavailable("Fewer than " + minimum + " valid prior sessions are available for the same-time-of-day volume baseline.");
  if (dollarSamples.length < minimum) return unavailable("Fewer than " + minimum + " valid prior daily bars are available for the dollar-volume estimate.");
  return {
    status: "ok",
    reason: "Baselines use prior IEX venue data only. They are not consolidated US-market volume or liquidity.",
    sameTimeOfDayMedianVolume: median(volumeSamples),
    averageDailyDollarVolume: dollarSamples.reduce((sum, value) => sum + value, 0) / dollarSamples.length,
    volumeSampleSessions: volumeSamples.length,
    dollarVolumeSampleSessions: dollarSamples.length,
    ...(process.env.RADAR_TECHNICAL_SIGNALS_ENABLED==="true"?{priorDailyCloses:daily.filter(b=>Number.isFinite(b.close)&&b.close>0).map(({sessionDate,close})=>({sessionDate,close}))}:{}),
    liquidityCoverage: "single-venue",
  };
}
