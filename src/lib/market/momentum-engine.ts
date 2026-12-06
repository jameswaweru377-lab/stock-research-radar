import {assessTechnicalSignal,type TechnicalSignalInput} from "./technical-signals";
import type {PatternContext} from "./classical-patterns";
import {analyzeChart,type ChartSignal} from "./chart-analysis";
/**
 * Deterministic intraday momentum feature and signal engine.
 * No network/provider calls. Inputs must come from an authorized source.
 * The score is research priority, not a probability of profit or trade advice.
 */
export type MomentumBar = { timestamp: string; open: number; high: number; low: number; close: number; volume: number };
export type MomentumStage = "unusual-activity" | "early-momentum" | "confirmed-breakout" | "overextended" | "momentum-reversal" | "insufficient-data";
export type MomentumRisk = "low-price" | "low-dollar-volume" | "liquidity-estimate-incomplete" | "wide-spread" | "spread-unavailable" | "high-volatility" | "low-float" | "dilution-risk" | "reverse-split" | "binary-event" | "halted" | "stale-data";
export type LiquidityCoverage = "consolidated" | "single-venue" | "unknown";
export type MomentumInput = {
  symbol: string;
  bars: MomentumBar[];
  /** Clock at which input was observed; absent means newest candle may be forming. */
  observedAt?: string;
  technicalBars?: MomentumBar[];
  technicalDailyCloses?: TechnicalSignalInput["priorDailyCloses"];
  technicalFeed?: TechnicalSignalInput["feed"];
  /** Timestamp of the regular-session open; bars must begin here for a true session VWAP. */
  sessionStartTimestamp: string;
  /** Cumulative session volume, including bars before the rolling feature window. */
  sessionCumulativeVolume: number;
  /** Sum of typical-price times volume from the regular-session open. */
  sessionCumulativeTypicalDollarVolume: number;
  sameTimeOfDayMedianVolume: number;
  averageDailyDollarVolume: number;
  /** Whether average dollar volume represents all US venues or only a partial venue feed. */
  liquidityCoverage: LiquidityCoverage;
  spreadBps: number | null;
  floatShares?: number | null;
  riskEvidence?: Partial<Record<Exclude<MomentumRisk, "low-price" | "low-dollar-volume" | "liquidity-estimate-incomplete" | "wide-spread" | "spread-unavailable" | "high-volatility" | "low-float">, boolean>>;
};
export type MomentumSessionContext={
 return2d:number|null;return5d:number|null;
 premarket:{observedBars:number;volume:number;returnFromFirstTrade:number|null;lastAt:string}|null;
};
export type MomentumFeatures = {
  patternContext?:PatternContext; sessionContext?:MomentumSessionContext; chartSignal?:ChartSignal; technicalSignal?:ReturnType<typeof assessTechnicalSignal>;
  lastPrice: number; return1m: number; return5m: number; return15m: number | null; return60m: number | null;
  acceleration5m: number; relativeVolume: number; vwap: number; distanceFromVwap: number;
  rsi14: number | null; previous15mHigh: number | null; brokePrevious15mHigh: boolean;
  averageDailyDollarVolume: number; spreadBps: number | null;
};
export type MomentumScoreComponents = { acceleration: number; relativeVolume: number; trend: number; liquidity: number; spread: number };
export type MomentumAssessment = {
  symbol: string; stage: MomentumStage; score: number | null; components: MomentumScoreComponents | null;
  features: MomentumFeatures | null; riskFlags: MomentumRisk[]; eligible: boolean; reasons: string[]; asOf: string | null;
};
export type MomentumThresholds = {
  minPrice: number; minAverageDailyDollarVolume: number; maxSpreadBps: number;
  minRelativeVolume: number; unusualScore: number; earlyScore: number; breakoutScore: number;
  overextendedVwapPct: number; reversal5mPct: number;
};
export const DEFAULT_MOMENTUM_THRESHOLDS: Readonly<MomentumThresholds> = Object.freeze({
  minPrice: 1, minAverageDailyDollarVolume: 500_000, maxSpreadBps: 100,
  minRelativeVolume: 2, unusualScore: 40, earlyScore: 60, breakoutScore: 70,
  overextendedVwapPct: 0.03, reversal5mPct: -0.015,
});
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const validNumber = (value: number) => Number.isFinite(value);
const validBar = (bar: MomentumBar) => {
  const values = [bar.open, bar.high, bar.low, bar.close, bar.volume];
  return typeof bar.timestamp === "string" && Number.isFinite(Date.parse(bar.timestamp)) &&
    values.every(validNumber) && bar.open > 0 && bar.high > 0 && bar.low > 0 &&
    bar.close > 0 && Number.isSafeInteger(bar.volume) && bar.volume > 0 &&
    bar.low <= Math.min(bar.open, bar.close) && bar.high >= Math.max(bar.open, bar.close) && bar.low <= bar.high;
};
function rsi(closes: number[], period = 14): number {
  let gains = 0, losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    if (change > 0) gains += change; else losses -= change;
  }
  if (losses === 0) return gains === 0 ? 50 : 100;
  const rs = (gains / period) / (losses / period);
  return 100 - 100 / (1 + rs);
}
function features(input: MomentumInput): MomentumFeatures | null {
  const bars = input.bars;
  if (!Array.isArray(bars) || bars.length < 6 || !bars.every(validBar) ||
      !validNumber(input.sessionCumulativeVolume) || input.sessionCumulativeVolume <= 0 ||
      !validNumber(input.sessionCumulativeTypicalDollarVolume) || input.sessionCumulativeTypicalDollarVolume <= 0 ||
      !validNumber(input.sameTimeOfDayMedianVolume) || input.sameTimeOfDayMedianVolume <= 0 ||
      !validNumber(input.averageDailyDollarVolume) || input.averageDailyDollarVolume < 0 ||
      (input.spreadBps !== null && (!validNumber(input.spreadBps) || input.spreadBps < 0))) return null;
  const sessionStart = Date.parse(input.sessionStartTimestamp);
  if (!Number.isFinite(sessionStart) || Date.parse(bars[0].timestamp) < sessionStart || Date.parse(bars[bars.length - 1].timestamp) < sessionStart) return null;
  for (let i = 1; i < bars.length; i++) {
    // Missing one-minute intervals invalidate the time-window labels and VWAP input.
    if (Date.parse(bars[i].timestamp) - Date.parse(bars[i - 1].timestamp) !== 60_000) return null;
  }
  const last = bars[bars.length - 1];
  const prior = (minutesAgo: number) => bars[bars.length - 1 - minutesAgo];
  const returnOver = (minutes: number) => {
    const base = prior(minutes);
    return base ? last.close / base.close - 1 : null;
  };
  const return1m = returnOver(1), return5m = returnOver(5);
  const return15m = bars.length >= 16 ? returnOver(15) : null;
  const return60m = bars.length >= 61 ? returnOver(60) : null;
  if (return1m === null || return5m === null) return null;
  const recentVolume = bars.reduce((sum, bar) => sum + bar.volume, 0);
  const recentDollarVolume = bars.reduce((sum, bar) => sum + ((bar.high + bar.low + bar.close) / 3) * bar.volume, 0);
  if (input.sessionCumulativeVolume < recentVolume || input.sessionCumulativeTypicalDollarVolume < recentDollarVolume) return null;
  const vwap = input.sessionCumulativeTypicalDollarVolume / input.sessionCumulativeVolume;
  const previous15mHigh = bars.length >= 16 ? Math.max(...bars.slice(-16, -1).map(bar => bar.high)) : null;
  const relativeVolume = input.sessionCumulativeVolume / input.sameTimeOfDayMedianVolume;
  const distanceFromVwap = last.close / vwap - 1;
  const acceleration5m = return15m === null ? 0 : return5m - return15m / 3;
  if (![vwap, relativeVolume, distanceFromVwap, acceleration5m].every(validNumber) || vwap <= 0 || (previous15mHigh !== null && !validNumber(previous15mHigh))) return null;
  const latestClosed=Date.parse(input.observedAt??"")>=Date.parse(last.timestamp)+60_000;
  const chartSignal=analyzeChart(bars,true,!latestClosed);
  return {
    chartSignal,
    ...(input.observedAt&&input.technicalBars&&input.technicalFeed?{technicalSignal:assessTechnicalSignal({bars:input.technicalBars,priorDailyCloses:input.technicalDailyCloses,observedAt:input.observedAt,position:"flat",feed:input.riskEvidence?.["stale-data"]?"unknown":input.technicalFeed,spreadBps:input.spreadBps,sessionStart:input.sessionStartTimestamp,halted:input.riskEvidence?.halted})}:{}),
    lastPrice: last.close, return1m, return5m, return15m, return60m,
    acceleration5m, relativeVolume, vwap, distanceFromVwap,
    rsi14: bars.length >= 15 ? rsi(bars.slice(-15).map(bar => bar.close)) : null,
    previous15mHigh, brokePrevious15mHigh: previous15mHigh !== null && last.close > previous15mHigh,
    averageDailyDollarVolume: input.averageDailyDollarVolume, spreadBps: input.spreadBps,
  };
}
function score(f: MomentumFeatures): MomentumScoreComponents {
  return {
    acceleration: 25 * clamp((f.acceleration5m + 0.002) / 0.018),
    relativeVolume: 25 * clamp(Math.log(Math.max(1, f.relativeVolume)) / Math.log(5)),
    trend: f.return60m === null
      ? 20 * (0.60 * Number(f.lastPrice > f.vwap) + 0.40 * clamp(((f.return15m ?? f.return5m) + 0.01) / 0.04))
      : 20 * (0.45 * Number(f.lastPrice > f.vwap) + 0.30 * clamp(((f.return15m ?? 0) + 0.01) / 0.04) + 0.25 * clamp((f.return60m + 0.02) / 0.08)),
    liquidity: 15 * clamp(Math.log10(Math.max(1, f.averageDailyDollarVolume / 100_000)) / 2),
    spread: f.spreadBps === null ? 0 : 15 * clamp(1 - f.spreadBps / 150),
  };
}
export function assessMomentum(input: MomentumInput, thresholds: MomentumThresholds = DEFAULT_MOMENTUM_THRESHOLDS): MomentumAssessment {
  const symbol = typeof input.symbol === "string" ? input.symbol.trim().toUpperCase() : "";
  const asOf = input.bars?.at(-1)?.timestamp ?? null;
  const fail = (reason: string): MomentumAssessment => ({
    symbol, stage: "insufficient-data", score: null, components: null, features: null,
    riskFlags: ["stale-data"], eligible: false, reasons: [reason], asOf,
  });
  if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) return fail("A valid US-equity symbol is required.");
  const f = features(input);
  if (!f) return fail("At least 6 valid, ordered one-minute bars, cumulative regular-session volume and dollar volume, and valid same-time-of-day volume, average dollar-volume and spread inputs are required.");
  const risks: MomentumRisk[] = [];
  if (f.lastPrice < thresholds.minPrice) risks.push("low-price");
  if (f.averageDailyDollarVolume < thresholds.minAverageDailyDollarVolume) risks.push("low-dollar-volume");
  if (input.liquidityCoverage !== "consolidated") risks.push("liquidity-estimate-incomplete");
  if (f.spreadBps === null) risks.push("spread-unavailable");
  else if (f.spreadBps > thresholds.maxSpreadBps) risks.push("wide-spread");
  if (f.return60m !== null && (f.return60m <= -0.10 || f.return60m >= 0.20)) risks.push("high-volatility");
  if (input.floatShares != null && validNumber(input.floatShares) && input.floatShares > 0 && input.floatShares < 20_000_000) risks.push("low-float");
  for (const key of ["dilution-risk", "reverse-split", "binary-event", "halted", "stale-data"] as const) {
    if (input.riskEvidence?.[key]) risks.push(key);
  }
  const components = score(f);
  const scoreValue = Math.round(Object.values(components).reduce((sum, value) => sum + value, 0) * 10) / 10;
  // High volatility is a caution flag, not an automatic exclusion. Excluding it would hide the fast movers this scanner is designed to detect.
  const hardIneligible = risks.includes("halted") || risks.includes("stale-data") || risks.includes("low-price") ||
    (risks.includes("low-dollar-volume") && input.liquidityCoverage === "consolidated") || risks.includes("wide-spread");
  const reasons = [
    "Momentum research score " + scoreValue + "/100. This is not a probability of profit.",
    "Relative volume " + f.relativeVolume.toFixed(2) + "x versus the same-time-of-day baseline.",
    "5-minute return " + (f.return5m * 100).toFixed(2) + "%; 15-minute return " + (f.return15m === null ? "not yet available" : (f.return15m * 100).toFixed(2) + "%") + ".",
    "Price is " + (f.distanceFromVwap * 100).toFixed(2) + "% from session VWAP.",
    f.chartSignal ? "Shared chart structure analysis: " + f.chartSignal.label + " (" + f.chartSignal.confidence + " evidence). This is context only and does not override Momentum Radar risk filters." : "Shared chart structure analysis is unavailable for this observation window.",
  ];
  if (risks.length) reasons.push("Risk flags: " + risks.join(", ") + ".");
  if (hardIneligible) return { symbol, stage: "insufficient-data", score: scoreValue, components, features: f, riskFlags: risks, eligible: false, reasons, asOf };
  let stage: MomentumStage = "insufficient-data";
  if (f.return5m <= thresholds.reversal5mPct && f.lastPrice < f.vwap) stage = "momentum-reversal";
  else if (f.distanceFromVwap >= thresholds.overextendedVwapPct || (f.rsi14 !== null && f.rsi14 >= 85)) stage = "overextended";
  else if (f.previous15mHigh !== null && f.brokePrevious15mHigh && f.relativeVolume >= 2.5 && scoreValue >= thresholds.breakoutScore) stage = "confirmed-breakout";
  else if (scoreValue >= thresholds.earlyScore && f.return15m !== null && f.relativeVolume >= thresholds.minRelativeVolume &&
      f.return5m >= 0.01 && f.return15m >= 0.015 && f.lastPrice > f.vwap) stage = "early-momentum";
  else if (scoreValue >= thresholds.unusualScore && f.relativeVolume >= 1.8 &&
      (f.return1m >= 0.005 || f.return5m >= 0.005 || f.acceleration5m >= 0.003)) stage = "unusual-activity";
  if (stage === "insufficient-data") reasons.push("The supplied observations do not meet the configured signal-stage rules.");
  return { symbol, stage, score: scoreValue, components, features: f, riskFlags: risks, eligible: true, reasons, asOf };
}
