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
};
type Options = { lookbackSessions?: number; minimumSamples?: number; intervalMinutes?: 1 | 5 };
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
  const intervalMinutes = options.intervalMinutes ?? 1;
  const maxIndex = Math.floor((390 - 1) / intervalMinutes);
  if (!validDate(currentSessionDate) || !Number.isSafeInteger(currentMinuteIndex) || currentMinuteIndex < 0 || currentMinuteIndex > maxIndex ||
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
      const minuteIndex = elapsed / (intervalMinutes * 60_000);
      if (!Number.isInteger(minuteIndex) || minuteIndex < 0 || minuteIndex > maxIndex || seen.has(minuteIndex)) {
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
    liquidityCoverage: "single-venue",
  };
}

export type MomentumBaselineCurve = {
  status: "ok" | "unavailable";
  reason: string | null;
  sameTimeOfDayMedianVolumeByInterval: number[];
  averageDailyDollarVolume: number | null;
  volumeSampleSessions: number;
  dollarVolumeSampleSessions: number;
  intervalMinutes: 5;
  liquidityCoverage: LiquidityCoverage;
};

/** Precomputes the 5-minute same-time-of-day cumulative-volume curve from five prior IEX sessions. */
export function computeMomentumBaselineCurve(
  currentSessionDate:string,
  history:HistoricalMomentumSession[],
  dailyBars:HistoricalDailyBar[],
  options:{lookbackSessions?:number;minimumSamples?:number}={},
):MomentumBaselineCurve{
  const lookback=options.lookbackSessions??5;
  const minimum=options.minimumSamples??5;
  if(!validDate(currentSessionDate)||!Array.isArray(history)||!Array.isArray(dailyBars)||
    !Number.isSafeInteger(lookback)||lookback<minimum||!Number.isSafeInteger(minimum)||minimum<3){
    return {status:"unavailable",reason:"Invalid baseline-curve inputs.",sameTimeOfDayMedianVolumeByInterval:[],averageDailyDollarVolume:null,volumeSampleSessions:0,dollarVolumeSampleSessions:0,intervalMinutes:5,liquidityCoverage:"single-venue"};
  }
  const curve:number[]=[];
  let latest:MomentumBaseline|null=null;
  for(let index=0;index<78;index++){
    const baseline=computeMomentumBaseline(currentSessionDate,index,history,dailyBars,{lookbackSessions:lookback,minimumSamples:minimum,intervalMinutes:5});
    latest=baseline;
    curve.push(baseline.status==="ok"&&baseline.sameTimeOfDayMedianVolume!==null?baseline.sameTimeOfDayMedianVolume:0);
  }
  if(!latest||latest.status!=="ok"||latest.averageDailyDollarVolume===null){
    return {status:"unavailable",reason:latest?.reason??"Historical IEX baseline is unavailable.",sameTimeOfDayMedianVolumeByInterval:[],averageDailyDollarVolume:null,volumeSampleSessions:latest?.volumeSampleSessions??0,dollarVolumeSampleSessions:latest?.dollarVolumeSampleSessions??0,intervalMinutes:5,liquidityCoverage:"single-venue"};
  }
  return {
    status:"ok",reason:"Five prior IEX sessions, same-time-of-day cumulative volume at five-minute intervals. Single-venue liquidity only.",
    sameTimeOfDayMedianVolumeByInterval:curve,averageDailyDollarVolume:latest.averageDailyDollarVolume,
    volumeSampleSessions:latest.volumeSampleSessions,dollarVolumeSampleSessions:latest.dollarVolumeSampleSessions,
    intervalMinutes:5,liquidityCoverage:"single-venue",
  };
}
