// Offline historical context only. No simulated execution or price imputation.
import type { Bar, SPIKE_RULES } from "./spikes";

const WINDOWS = [
  ["r1Excess", 1, false], ["r5Excess", 5, false], ["r20Excess", 20, false],
  ["open1Excess", 1, true], ["open5Excess", 5, true],
] as const;
type Window = (typeof WINDOWS)[number][0];
type Totals = {sum: number; n: number};
type Pair = {event: Totals; benchmark: Totals};
const avg = (xs: readonly number[]) => xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;

/** HAC for the mean conditional on having paired events; absent sessions contribute zero score, not zero return. */
export function meanSessionT(series: readonly (number | undefined)[], horizon: number) {
  const observed = series.filter((x): x is number => x !== undefined);
  const n = observed.length, mean = avg(observed);
  const lags = Math.min(Math.max(0, series.length - 1), Math.max(horizon - 1, Math.floor(4 * (series.length / 100) ** (2 / 9))));
  if (mean === null || n < 3 || series.length <= horizon) return {n, mean, t: null, lags};
  const scores = series.map(x => x === undefined ? 0 : x - mean);
  let variance = scores.reduce((s, x) => s + x * x, 0);
  for (let lag = 1; lag <= lags; lag++) {
    let covariance = 0;
    for (let i = lag; i < scores.length; i++) covariance += scores[i] * scores[i-lag];
    variance += 2 * (1 - lag / (lags + 1)) * covariance;
  }
  const se = Math.sqrt(Math.max(0, variance)) / n;
  return {n, mean, t: se ? mean / se : null, lags};
}

const isoDate = (date: string) => {
  const parsed = new Date(date);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date;
};
const nyDate = new Intl.DateTimeFormat("sv-SE", {timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit"});

/** Stream each symbol once; aggregate only windows with exact exchange sessions. */
export function createSpikeInference(sessions: readonly string[], from: string, to: string, rules: typeof SPIKE_RULES) {
  if (!sessions.length || sessions.some((day, i) => !isoDate(day) || (i > 0 && day <= sessions[i-1]))) {
    throw Error("Expected a strictly increasing exchange calendar (YYYY-MM-DD)");
  }
  if (!isoDate(from) || !isoDate(to) || from > to || from < sessions[0] || to > sessions[sessions.length-1]) {
    throw Error("Sample bounds must fall within the supplied calendar");
  }
  const sample = sessions.filter(day => day >= from && day <= to);
  if (!sample.length) throw Error("No sessions in sample");
  const index = new Map(sessions.map((day, i) => [day, i]));
  const lo = index.get(sample[0])!, hi = index.get(sample[sample.length-1])!;
  const pairs = new Map<Window, Map<number, Pair>>(WINDOWS.map(([key]) => [key, new Map()]));
  const purged = new Map<Window, number>();
  const seen = new Set<string>();
  let qualifyingEvents = 0;
  const add = (symbol: string, input: readonly Bar[]) => {
    if (!/^[A-Z]{1,5}(\.[A-Z])?$/.test(symbol) || seen.has(symbol)) throw Error("Invalid or repeated symbol");
    seen.add(symbol);
    const positions: number[] = [];
    const bars = input.map((bar, i) => {
      if (typeof bar.t !== "string" || !(/Z$|[+-]\d\d:\d\d$/.test(bar.t)) || !Number.isFinite(Date.parse(bar.t))) throw Error("Expected timestamped daily bars");
      const day = nyDate.format(new Date(bar.t)), position = index.get(day);
      if (position === undefined || (i > 0 && position <= positions[i-1])) throw Error(`Unindexed, duplicate or unordered bar: ${symbol} ${day}`);
      if (!Number.isFinite(bar.c) || !Number.isFinite(bar.v) || !Number.isFinite(bar.c * bar.v) || bar.c <= 0 || bar.v < 0) {
        throw Error(`Invalid close or volume: ${symbol} ${day}`);
      }
      positions.push(position);
      return {...bar, t: day};
    });
    const {history, maxGapDays, minPrevClose, maxAvgDollars20, minJump, minDollars} = rules;
    const dollars = bars.map(b => b.c * b.v);
    for (let i = history; i < bars.length; i++) {
      const position = positions[i];
      if (position < lo || position > hi || positions[i-1] !== position - 1) continue;
      const avgDollars = avg(dollars.slice(i-20, i))!;
      if (Date.parse(bars[i].t) - Date.parse(bars[i-1].t) > maxGapDays * 86_400_000 ||
          bars[i-1].c < minPrevClose || avgDollars <= 0 || avgDollars >= maxAvgDollars20) continue;
      const jumped = bars[i].c / bars[i-1].c - 1 >= minJump;
      const isEvent = jumped && dollars[i] >= minDollars;
      if (isEvent) qualifyingEvents++;
      else if (jumped) continue; // Low-volume jumps are not non-jump controls.
      for (const [key, horizon, fromOpen] of WINDOWS) {
        if (position + horizon > hi) {
          if (isEvent) purged.set(key, (purged.get(key) ?? 0) + 1);
          continue;
        }
        // Strictly increasing positions imply a full, contiguous chain when its end matches.
        if (positions[i+horizon] !== position + horizon) continue;
        const entry = fromOpen ? bars[i+1].o : bars[i].c;
        const change = bars[i+horizon].c / entry - 1;
        if (!Number.isFinite(change) || !Number.isFinite(entry) || entry <= 0) continue;
        const first = pairs.get(key)!;
        const pair = first.get(position) ?? {event:{sum:0,n:0}, benchmark:{sum:0,n:0}};
        const bucket = isEvent ? pair.event : pair.benchmark;
        bucket.sum += change;
        bucket.n++;
        first.set(position, pair);
      }
    }
  };
  const summarize = () => {
    const results = Object.fromEntries(WINDOWS.map(([key, horizon]) => {
      const group = pairs.get(key)!;
      let pairedEvents = 0, unpairedEvents = 0;
      const series = sample.map((_, i) => {
        const pair = group.get(lo+i);
        if (!pair?.event.n) return undefined;
        if (!pair.benchmark.n) { unpairedEvents += pair.event.n; return undefined; }
        pairedEvents += pair.event.n;
        return pair.event.sum / pair.event.n - pair.benchmark.sum / pair.benchmark.n;
      });
      const purgedEvents = purged.get(key) ?? 0;
      return [key, {...meanSessionT(series, horizon), pairedEvents, unpairedEvents, purgedEvents,
        missingWindowEvents: qualifyingEvents - pairedEvents - unpairedEvents - purgedEvents}];
    }));
    return {version: "small-stock-spikes-inference-v2", interpretation: "Historical gross excess only; not after-cost evidence",
      from, to, sessions: sample.length, symbols: seen.size, qualifyingEvents, ...results};
  };
  return {add, summarize};
}
