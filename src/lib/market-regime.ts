/** Deterministic descriptive research. No prices, provider calls or recommendations. */
import { importHistoryCsv, type HistoryBar, type HistorySeries } from "./history";

export const ANALYSIS_WINDOW = 61;
export const MAX_ANALYSIS_ASSETS = 20;
const DAY = 86_400_000;
const MIN_DOLLAR_VOLUME = 100_000;

export type MarketRegime = "bullish" | "bearish" | "sideways" | "high-volatility" | "crisis" | "insufficient-data";
export type MarketMetrics = {
  close: number;
  sma20: number;
  sma50: number;
  trendGap: number;
  atr14: number;
  atr14Pct: number;
  realizedVol20: number;
  return60: number;
  drawdown60: number;
  medianDollarVolume20: number;
};
export type RegimeResult = {
  regime: MarketRegime;
  asOf: string | null;
  symbol: string | null;
  source: string | null;
  importedAt: string | null;
  metrics: MarketMetrics | null;
  reason: string;
  dates: string[];
};
export type ScoreComponents = { relativeMomentum: number; trend: number; stability: number; liquidity: number };
export type RankedObservation = {
  rank: number;
  symbol: string;
  asOf: string;
  source: string;
  importedAt: string;
  adjustment: "split-adjusted";
  metrics: MarketMetrics;
  relativeReturn: number;
  score: number;
  components: ScoreComponents;
  fundamentalsStatus: "unavailable";
};
export type RankingExclusion = { symbol: string; reason: string };
export type BreadthResult = {
  submitted: number;
  comparable: number;
  aboveSma50: number | null;
  percentAboveSma50: number | null;
  reason: string;
};
export type UniverseResult = {
  benchmark: RegimeResult;
  ranked: RankedObservation[];
  excluded: RankingExclusion[];
  breadth: BreadthResult;
};

type CompleteBar = { date: string; open: number; high: number; low: number; close: number; volume: number };
type WindowResult = { window: CompleteBar[]; metrics: MarketMetrics } | { reason: string };

function validSessionDate(date: string): boolean {
  const ms = Date.parse(date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(ms)) return false;
  const instant = new Date(ms);
  return instant.toISOString().slice(0, 10) === date && instant.getUTCDay() !== 0 && instant.getUTCDay() !== 6;
}

function completeBar(bar: HistoryBar): bar is CompleteBar {
  const { open, high, low, close, volume } = bar;
  const valid = (price: number | null): price is number =>
    price !== null && Number.isFinite(price) && price >= 1e-9 && price <= 1e9;
  return valid(open) && valid(high) && valid(low) && valid(close) &&
    low <= Math.min(open, close) && high >= Math.max(open, close) && low <= high &&
    volume !== null && Number.isSafeInteger(volume) && volume > 0;
}

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Import is browser-local; the caller attests permission, USD and adjustment basis. */
export function importAuthorizedAnalysisCsv(
  text: string,
  metadata: { symbol: string; source: string; adjustment: string; currency: string; authorized: boolean },
  importedAt?: string,
): HistorySeries {
  if (metadata.authorized !== true) throw new Error("Confirm you are authorized to use this export.");
  return importHistoryCsv(text, metadata, importedAt);
}

function measure(series: HistorySeries, asOf: string): WindowResult {
  const metadata = series.metadata;
  if (metadata.adjustment !== "split-adjusted") return { reason: "A declared split-adjusted OHLCV price and volume basis is required." };
  if (metadata.currency !== "USD" || !metadata.symbol?.trim() || !metadata.source?.trim() ||
      !Number.isFinite(Date.parse(series.importedAt))) return { reason: "Source, symbol, USD currency and import timestamp are required." };
  if (!validSessionDate(asOf) || asOf > new Date(series.importedAt).toISOString().slice(0, 10)) {
    return { reason: "Choose a valid completed weekday observation date, no later than import." };
  }

  // Future observations do not contribute to date alignment, coverage or features.
  const eligible = series.bars.filter(bar => bar.date <= asOf);
  const window = eligible.slice(-ANALYSIS_WINDOW);
  if (window.at(-1)?.date !== asOf || window.length < ANALYSIS_WINDOW) {
    return { reason: "Exactly the requested as-of date and at least 61 preceding daily observations (including that date) are required." };
  }
  for (let i = 0; i < window.length; i++) {
    const row = window[i];
    if (!validSessionDate(row.date) || (i > 0 && row.date <= window[i - 1].date)) {
      return { reason: "Daily observation dates must be valid, ascending and unique." };
    }
    if (i > 0 && (Date.parse(row.date) - Date.parse(window[i - 1].date)) / DAY > 4) {
      return { reason: "An unexplained calendar gap exceeds four days in the measurement window." };
    }
    if (!completeBar(row)) return { reason: "A complete, finite positive OHLCV row is required for every measurement date." };
  }
  const rows = window as CompleteBar[];
  const close = rows.at(-1)!.close;
  const sma20 = average(rows.slice(-20).map(r => r.close));
  const sma50 = average(rows.slice(-50).map(r => r.close));
  const returns: number[] = [];
  const trueRanges: number[] = [];
  for (let i = rows.length - 20; i < rows.length; i++) {
    returns.push(Math.log(rows[i].close / rows[i - 1].close));
    if (i >= rows.length - 14) {
      trueRanges.push(Math.max(rows[i].high - rows[i].low,
        Math.abs(rows[i].high - rows[i - 1].close),
        Math.abs(rows[i].low - rows[i - 1].close)));
    }
  }
  const mean = average(returns);
  const realizedVol20 = Math.sqrt(average(returns.map(r => (r - mean) ** 2))) * Math.sqrt(252);
  const atr14 = average(trueRanges);
  const metrics: MarketMetrics = {
    close, sma20, sma50, trendGap: sma20 / sma50 - 1,
    atr14, atr14Pct: atr14 / close, realizedVol20,
    return60: close / rows[0].close - 1,
    drawdown60: 1 - close / Math.max(...rows.map(r => r.close)),
    medianDollarVolume20: median(rows.slice(-20).map(r => r.close * r.volume)),
  };
  if (!Object.values(metrics).every(Number.isFinite)) return { reason: "Computed features are not finite." };
  return { window: rows, metrics };
}

/** Five ordered regimes; an independent unavailable state prevents unsupported labels. */
export function classifyMarketRegime(series: HistorySeries | null, asOf?: string): RegimeResult {
  const date = asOf ?? series?.bars.at(-1)?.date ?? null;
  const base = {
    asOf: date,
    symbol: series?.metadata.symbol ?? null,
    source: series?.metadata.source ?? null,
    importedAt: series?.importedAt ?? null,
  };
  const unavailable = (reason: string): RegimeResult => ({ ...base, regime: "insufficient-data", metrics: null, reason, dates: [] });
  if (!series || !date) return unavailable("No benchmark observations supplied.");
  const measured = measure(series, date);
  if ("reason" in measured) return unavailable(measured.reason);
  const m = measured.metrics;
  let regime: MarketRegime;
  let reason: string;
  if (m.drawdown60 >= .20 || (m.realizedVol20 >= .60 && m.atr14Pct >= .05)) {
    regime = "crisis";
    reason = "Current drawdown from the 61-observation close peak is at least 20%, or annualized volatility is at least 60% with ATR at least 5% of close.";
  } else if (m.realizedVol20 >= .35 || m.atr14Pct >= .03) {
    regime = "high-volatility";
    reason = "Annualized 20-return realized volatility is at least 35% or 14-observation ATR is at least 3% of close.";
  } else if (m.close > m.sma50 && m.trendGap >= .01) {
    regime = "bullish";
    reason = "Close exceeds SMA50 and SMA20 exceeds SMA50 by at least 1%.";
  } else if (m.close < m.sma50 && m.trendGap <= -.01) {
    regime = "bearish";
    reason = "Close is below SMA50 and SMA20 is at least 1% below SMA50.";
  } else {
    regime = "sideways";
    reason = "Neither the directional trend rules nor the stress thresholds are met.";
  }
  return { ...base, regime, metrics: m, reason, dates: measured.window.map(r => r.date) };
}

function points(metrics: MarketMetrics, relativeReturn: number): ScoreComponents {
  return {
    relativeMomentum: 40 * clamp((relativeReturn + .20) / .40),
    trend: 20 * clamp((metrics.trendGap + .05) / .10),
    stability: 25 * clamp(1 - metrics.realizedVol20 / .60),
    liquidity: 15 * clamp((metrics.medianDollarVolume20 - MIN_DOLLAR_VOLUME) / 9_900_000),
  };
}

/** Descriptive rank in explicitly supplied, date-aligned files, never an investment recommendation. */
export function rankResearchUniverse(
  benchmark: HistorySeries | null, candidates: HistorySeries[],
  options: { asOf?: string; universeDeclared?: boolean } = {},
): UniverseResult {
  const base = classifyMarketRegime(benchmark, options.asOf);
  const result: UniverseResult = {
    benchmark: base, ranked: [], excluded: [],
    breadth: { submitted: candidates.length, comparable: 0, aboveSma50: null,
      percentAboveSma50: null, reason: "No comparable submitted universe." },
  };
  if (!base.metrics || !base.asOf || !benchmark) {
    result.excluded = candidates.map(s => ({ symbol: s.metadata.symbol, reason: "Benchmark measurement is unavailable." }));
    return result;
  }
  if (candidates.length > MAX_ANALYSIS_ASSETS) {
    result.breadth.reason = "Maximum 20 submitted candidate files.";
    result.excluded = candidates.map(s => ({ symbol: s.metadata.symbol, reason: result.breadth.reason }));
    return result;
  }
  const counts = new Map<string, number>();
  for (const item of candidates) counts.set(item.metadata.symbol, (counts.get(item.metadata.symbol) ?? 0) + 1);
  let above = 0;
  for (const item of candidates) {
    const symbol = item.metadata.symbol;
    const reject = (reason: string) => result.excluded.push({ symbol, reason });
    if (symbol === benchmark.metadata.symbol) { reject("Benchmark cannot also be a ranked candidate."); continue; }
    if ((counts.get(symbol) ?? 0) > 1) { reject("Duplicate candidate symbol."); continue; }
    if (item.metadata.source !== benchmark.metadata.source) { reject("Source differs from benchmark; comparable provider evidence required."); continue; }
    const observation = classifyMarketRegime(item, base.asOf);
    if (!observation.metrics) { reject(observation.reason); continue; }
    if (observation.dates.length !== base.dates.length || observation.dates.some((date, i) => date !== base.dates[i])) {
      reject("Candidate session labels do not exactly align to the benchmark measurement window."); continue;
    }
    result.breadth.comparable++;
    const m = observation.metrics;
    if (m.close > m.sma50) above++;
    if (m.medianDollarVolume20 < MIN_DOLLAR_VOLUME) {
      reject("Liquidity gate: median trailing 20-observation dollar volume is below $100,000."); continue;
    }
    const relativeReturn = m.return60 - base.metrics.return60;
    const components = points(m, relativeReturn);
    const score = Object.values(components).reduce((sum, value) => sum + value, 0);
    result.ranked.push({ rank: 0, symbol, asOf: base.asOf, source: item.metadata.source,
      importedAt: item.importedAt, adjustment: "split-adjusted", metrics: m, relativeReturn, score,
      components, fundamentalsStatus: "unavailable" });
  }
  result.ranked.sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol, "en"));
  result.ranked.forEach((item, i) => { item.rank = i + 1; });
  if (options.universeDeclared !== true) {
    result.breadth.reason = "Breadth requires an explicitly declared comparable universe, not just selected tickers.";
  } else if (candidates.length < 3) {
    result.breadth.reason = "Breadth requires at least three submitted candidate stocks.";
  } else if (result.breadth.comparable !== candidates.length) {
    result.breadth.reason = "Every submitted universe member must have comparable source and date-aligned complete observations.";
  } else {
    result.breadth.aboveSma50 = above;
    result.breadth.percentAboveSma50 = above / candidates.length;
    result.breadth.reason = "Share above SMA50 in the declared supplied subset only; not exchange-wide or independently verified universe coverage.";
  }
  return result;
}
