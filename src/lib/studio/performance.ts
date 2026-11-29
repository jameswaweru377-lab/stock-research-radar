/** Daily, split-adjusted IEX observations. No intraday or order endpoints. */
import { unstable_cache } from "next/cache";
import type { PerformanceEvidence, ReturnPeriod, LongReturnPeriod } from "./types";
import { calculateTechnicals, unavailableTechnicals, type TechnicalBar } from "./technical";

export const PERFORMANCE_SOURCE = "Alpaca IEX daily";
export const PERFORMANCE_MAX_SYMBOLS = 16; // Includes SPY, the observation-calendar proxy.
const DAY = 86_400_000;
const CACHE_MS = 3_600_000;
const LOOKBACK_BUFFER = 10;
const BOUNDARY_TOLERANCE = 7;
const nyDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const nyTime = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

export type DailyBar = TechnicalBar;
const emptyReturns = (): Record<ReturnPeriod, number | null> => ({ "1d": null, "1w": null, "1m": null, "3m": null, "6m": null, "1y": null });
const dayMs = (day: string) => Date.parse(day + "T00:00:00Z");
const shiftDays = (day: string, offset: number) => new Date(dayMs(day) + offset * DAY).toISOString().slice(0, 10);
const weekday = (day: string) => ![0, 6].includes(new Date(dayMs(day)).getUTCDay());
function validDay(day: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(dayMs(day)) && shiftDays(day, 0) === day;
}
function shiftMonths(day: string, offset: number): string {
  const value = new Date(dayMs(day));
  const target = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + offset, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(value.getUTCDate(), last));
  return target.toISOString().slice(0, 10);
}
function expectedWeekday(now: Date): string {
  let day = shiftDays(nyDate.format(now), -1);
  while (!weekday(day)) day = shiftDays(day, -1);
  return day;
}

export function unavailablePerformance(symbol: string, reason: string, retrievedAt: string | null = null): PerformanceEvidence {
  return {
    symbol, status: "unavailable", source: PERFORMANCE_SOURCE, asOf: null, retrievedAt,
    adjustmentMethod: "split", reason, latestClose: null, returns: emptyReturns(), points: [],
    sma20: null, sma50: null, sma200: null, volatility: null, relativeVolume: null,
    technicals: unavailableTechnicals({ source: PERFORMANCE_SOURCE, retrievedAt, stale: false, sessionAligned: false }, reason),
  };
}

export function normalizeDailyBars(raw: unknown, start: string, end: string): DailyBar[] {
  if (!Array.isArray(raw) || raw.length > 280) throw new Error("Invalid daily bar count.");
  const result: DailyBar[] = [];
  let previous = "";
  for (const bar of raw) {
    if (!bar || typeof bar !== "object" || typeof bar.t !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.0+)?(?:Z|[+-]\d{2}:\d{2})$/.test(bar.t) ||
        !validDay(bar.t.slice(0, 10)) || !Number.isFinite(Date.parse(bar.t))) throw new Error("Invalid daily bar timestamp.");
    const instant = new Date(bar.t);
    const date = nyDate.format(instant);
    const { o, h, l, c, v } = bar as { o: number; h: number; l: number; c: number; v: number };
    if (date < start || date > end || date <= previous || !weekday(date) || nyTime.format(instant) !== "00:00:00" ||
        ![o, h, l, c].every(n => typeof n === "number" && Number.isFinite(n) && n > 0) ||
        h < Math.max(o, l, c) || l > Math.min(o, h, c) || typeof v !== "number" || !Number.isFinite(v) || v < 0) {
      throw new Error("Invalid, duplicate or out-of-range daily IEX bar.");
    }
    result.push({ date, open: o, high: h, low: l, close: c, volume: v });
    previous = date;
  }
  return result;
}

const avg = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;
const finite = (value: number): number | null => Number.isFinite(value) ? value : null;

/** Use SPY observed session dates to align period endpoints and technical windows.
 * Never interpolate missing observations. Previous weekdays are a conservative age
 * check, not an exchange holiday calendar. */
export function summarizePerformance(symbol: string, rows: DailyBar[], now: Date, retrievedAt: string, referenceDates?: string[], includeChart = false): PerformanceEvidence {
  if (!rows.length) return unavailablePerformance(symbol, "No valid IEX daily observations returned.", retrievedAt);
  const latest = rows[rows.length - 1];
  const observations = new Map(rows.map(row => [row.date, row]));
  const reference = referenceDates?.length ? referenceDates : rows.map(row => row.date);
  const eligibleDates = reference.filter(date => date <= latest.date);
  const lastReference = reference[reference.length - 1];
  const dateAligned = eligibleDates[eligibleDates.length - 1] === latest.date;
  const stale = latest.date < expectedWeekday(now) || latest.date < lastReference;
  const returns = emptyReturns();
  const targets: [Exclude<ReturnPeriod, "1d">, string][] = [
    ["1w", shiftDays(latest.date, -7)], ["1m", shiftMonths(latest.date, -1)],
    ["3m", shiftMonths(latest.date, -3)], ["6m", shiftMonths(latest.date, -6)],
    ["1y", shiftMonths(latest.date, -12)],
  ];
  const priceReturn = (date: string | undefined): number | null => {
    const baseline = date ? observations.get(date) : undefined;
    return baseline ? finite((latest.close / baseline.close - 1) * 100) : null;
  };
  let yearToDate: number | null = null;
  if (dateAligned) {
    const priorYearEnd = (Number(latest.date.slice(0, 4)) - 1) + "-12-31";
    const yearBoundary = eligibleDates.findLast(d => d <= priorYearEnd);
    if (referenceDates?.length && yearBoundary && dayMs(priorYearEnd) - dayMs(yearBoundary) <= BOUNDARY_TOLERANCE * DAY) yearToDate = priceReturn(yearBoundary);
    const previous = eligibleDates[eligibleDates.length - 2];
    if (previous && dayMs(latest.date) - dayMs(previous) <= 4 * DAY) returns["1d"] = priceReturn(previous);
    for (const [period, target] of targets) {
      const date = eligibleDates.findLast(d => d <= target);
      if (date && dayMs(target) - dayMs(date) <= BOUNDARY_TOLERANCE * DAY) returns[period] = priceReturn(date);
    }
  }

  const window = (length: number): DailyBar[] | null => {
    if (!dateAligned || eligibleDates.length < length) return null;
    const dates = eligibleDates.slice(-length);
    if (dates.some((d, i) => !observations.has(d) || (i > 0 && dayMs(d) - dayMs(dates[i - 1]) > 4 * DAY))) return null;
    return dates.map(d => observations.get(d)!);
  };
  const movingAverage = (length: number) => {
    const values = window(length);
    return values ? finite(avg(values.map(r => r.close))) : null;
  };
  const shortWindow = window(21);
  const logReturns = shortWindow?.slice(1).map((row, i) => Math.log(row.close / shortWindow[i].close));
  const mean = logReturns ? avg(logReturns) : null;
  const volatility = logReturns && mean !== null
    ? finite(Math.sqrt(avg(logReturns.map(value => (value - mean) ** 2))) * Math.sqrt(252) * 100) : null;
  const pastVolume = shortWindow ? avg(shortWindow.slice(0, 20).map(r => r.volume)) : 0;
  const relativeVolume = shortWindow && pastVolume > 0 ? finite(latest.volume / pastVolume) : null;
  const sma20 = movingAverage(20);
  const sma50 = movingAverage(50);
  const sma200 = movingAverage(200);

  // Indicators use the latest complete suffix of the observed reference dates.
  // A missing reference session breaks smoothing, rather than interpolating a bar.
  const suffix: DailyBar[] = [];
  if (dateAligned) for (let i = eligibleDates.length - 1; i >= 0; i--) {
    const date = eligibleDates[i];
    const bar = observations.get(date);
    if (!bar || (suffix.length && dayMs(suffix[0].date) - dayMs(date) > 4 * DAY)) break;
    suffix.unshift(bar);
  }
  const technicals = calculateTechnicals(suffix, {
    source: PERFORMANCE_SOURCE, retrievedAt, stale, sessionAligned: Boolean(referenceDates?.length) && dateAligned,
    truncated: suffix.length < eligibleDates.length,
  });
  const issues: string[] = [];
  if (latest.date < expectedWeekday(now)) issues.push("Last IEX bar predates the previous US weekday; a market holiday or missing observations may explain the gap.");
  if (latest.date < lastReference) issues.push("Last observation is older than the SPY reference.");
  if (!referenceDates?.length) issues.push("SPY reference observations unavailable; session alignment is unverified.");
  if (!dateAligned || Object.values(returns).some(value => value === null) || [sma20, sma50, sma200, volatility, relativeVolume].some(value => value === null)) {
    issues.push("Some period boundaries or indicator windows lack complete eligible observations.");
  }
  return {
    symbol, status: stale ? "stale" : issues.length ? "partial" : "ok", source: PERFORMANCE_SOURCE,
    asOf: latest.date, retrievedAt, adjustmentMethod: "split", reason: issues.join(" ") || null,
    latestClose: latest.close, returns,
    points: rows.filter(row => row.date >= shiftMonths(latest.date, -12)).map(({ date, close }) => ({ date, close })),
    ...(includeChart ? { chartBars: rows, yearToDate } : {}),
    sma20, sma50, sma200, volatility, relativeVolume, technicals,
  };
}

type ProviderBundle = { retrievedAt: string; series: Record<string, DailyBar[]>; invalidSymbols: string[] };
export const longReturnPeriods: readonly LongReturnPeriod[]=["2y","3y","5y"];
/** Reuse the same split-adjusted feed and exact SPY reference date; no IPO substitution. */
export function addLongReturn(base:Record<string,PerformanceEvidence>,period:LongReturnPeriod,bundle:ProviderBundle|null):Record<string,PerformanceEvidence>{
 const spy=base.SPY;
 const boundary=spy?.asOf?shiftMonths(spy.asOf,-12*Number(period[0])):null;
 const anchor=boundary&&bundle&&!bundle.invalidSymbols.includes("SPY")?bundle.series.SPY?.findLast(row=>row.date<=boundary&&dayMs(boundary)-dayMs(row.date)<=BOUNDARY_TOLERANCE*DAY):undefined;
 return Object.fromEntries(Object.entries(base).map(([symbol,e])=>{
  const older=anchor&&bundle&&!bundle.invalidSymbols.includes(symbol)?bundle.series[symbol]?.find(row=>row.date===anchor.date):undefined;
  const available=older&&anchor&&e.asOf&&e.asOf===spy?.asOf&&e.latestClose!==null&&e.status!=="unavailable"&&e.status!=="stale"&&older.close>0&&e.latestClose>0&&bundle;
  const percent=available?(e.latestClose!/older!.close-1)*100:NaN;
  return [symbol,{...e,longReturns:{...e.longReturns,[period]:available&&Number.isFinite(percent)?{percent,from:anchor!.date,to:e.asOf!,retrievedAt:bundle!.retrievedAt}:null}}];
 }));
}
async function fetchDailyBundle(symbols: string[], start: string, end: string): Promise<ProviderBundle> {
  const url = new URL("https://data.alpaca.markets/v2/stocks/bars");
  for (const [key, value] of Object.entries({
    symbols: symbols.join(","), timeframe: "1Day", start: start + "T00:00:00Z", end: end + "T23:59:59Z",
    feed: "iex", adjustment: "split", currency: "USD", sort: "asc", limit: "5000",
  })) url.searchParams.set(key, value);
  const response = await fetch(url, {
    headers: { "APCA-API-KEY-ID": process.env.ALPACA_API_KEY!, "APCA-API-SECRET-KEY": process.env.ALPACA_API_SECRET!, Accept: "application/json" },
    cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("provider");
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== "object") throw new Error("provider");
  const { bars, next_page_token } = payload as { bars?: unknown; next_page_token?: unknown };
  if (next_page_token !== undefined && next_page_token !== null && next_page_token !== "") throw new Error("partial");
  if (!bars || typeof bars !== "object" || Array.isArray(bars)) throw new Error("provider");
  const series: Record<string, DailyBar[]> = {};
  const invalidSymbols: string[] = [];
  for (const symbol of symbols) {
    try {
      series[symbol] = normalizeDailyBars(Object.hasOwn(bars, symbol) ? (bars as Record<string, unknown>)[symbol] : [], start, end);
    } catch { invalidSymbols.push(symbol); }
  }
  return { retrievedAt: new Date().toISOString(), series, invalidSymbols };
}

// Revalidation stores the original retrieval timestamp with the validated bars.
// Also coalesce requests within a warm instance; keep the cache bounded.
const pending = new Map<string, Promise<ProviderBundle>>();
const warm = new Map<string, { expires: number; bundle: ProviderBundle }>();
const failures = new Map<string, { expires: number; code: "provider" | "partial" }>();

async function loadDailyBundle(symbols: string[], start: string, end: string, longHistory=false): Promise<ProviderBundle> {
  // An hourly key prevents Next's stale-while-revalidate cache from serving an
  // older hour's observations with a new retrieval timestamp.
  const ttl=longHistory?DAY:CACHE_MS;
  const hour = Math.floor(Date.now() / ttl);
  const key = symbols.join(",") + "|" + start + "|" + end + "|" + hour + "|" + longHistory;
  const cached = warm.get(key);
  if (cached && cached.expires > Date.now()) return cached.bundle;
  const failure = failures.get(key);
  if (failure && failure.expires > Date.now()) throw new Error(failure.code);
  const concurrent = pending.get(key);
  if (concurrent) return concurrent;
  if (pending.size >= 8) throw new Error("provider");
  const retrieve = process.env.NODE_ENV === "test" ? fetchDailyBundle
    : unstable_cache(fetchDailyBundle, ["studio-market-performance-v2", String(hour), String(longHistory)], { revalidate: ttl/1000 });
  const request = retrieve(symbols, start, end);
  pending.set(key, request);
  try {
    const bundle = await request;
    if (warm.size >= 16) warm.delete(warm.keys().next().value!);
    warm.set(key, { expires: Date.now() + ttl, bundle });
    failures.delete(key);
    return bundle;
  } catch (error) {
    // Limit retries on a failing provider; do not cache transport diagnostics,
    // credentials or unverified observations.
    const code = error instanceof Error && error.message === "partial" ? "partial" : "provider";
    if (failures.size >= 16) failures.delete(failures.keys().next().value!);
    failures.set(key, { expires: Date.now() + 60_000, code });
    throw new Error(code);
  } finally { pending.delete(key); }
}

export async function getPerformanceBundle(symbols: string[], now = new Date(), includeChart = false): Promise<Record<string, PerformanceEvidence>> {
  if (!symbols.length || symbols.length > PERFORMANCE_MAX_SYMBOLS || !symbols.every(symbol => /^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)) || !Number.isFinite(now.getTime())) return {};
  const requested = [...new Set(symbols)].sort();
  const canonical = [...new Set([...requested, "SPY"])].sort();
  if (canonical.length > PERFORMANCE_MAX_SYMBOLS) return {};
  const unavailable = (reason: string) => Object.fromEntries(requested.map(symbol => [symbol, unavailablePerformance(symbol, reason)]));
  if (process.env.ALPACA_HISTORY_ENABLED !== "true" || !process.env.ALPACA_API_KEY || !process.env.ALPACA_API_SECRET) {
    return unavailable("Historical IEX data is not enabled or authorized.");
  }
  // Exclude all current New York date bars, even after a session ends.
  const end = shiftDays(nyDate.format(now), -1);
  const start = shiftDays(shiftMonths(end, -12), -LOOKBACK_BUFFER);
  try {
    const bundle = await loadDailyBundle(canonical, start, end);
    const reference = bundle.series.SPY?.map(row => row.date);
    let result:Record<string,PerformanceEvidence> = Object.fromEntries(canonical.map(symbol => [symbol, bundle.invalidSymbols.includes(symbol)
      ? unavailablePerformance(symbol, "Provider returned invalid daily observations.", bundle.retrievedAt)
      : summarizePerformance(symbol, bundle.series[symbol] ?? [], now, bundle.retrievedAt, reference, includeChart)]));
    // Three small historical anchor windows rather than five years of bars for
    // every profile. Keep each cohort sequential; older failures cannot erase current evidence.
    if(result.SPY.status==="ok"&&result.SPY.asOf){
      const latest=result.SPY.asOf;
      for(const period of longReturnPeriods){
        const target=shiftMonths(latest,-12*Number(period[0]));
        const older=await loadDailyBundle(canonical,shiftDays(target,-BOUNDARY_TOLERANCE),target,true).catch(()=>null);
        result=addLongReturn(result,period,older);
      }
    }
    return Object.fromEntries(requested.map(symbol=>[symbol,result[symbol]]));
  } catch (error) {
    return unavailable(error instanceof Error && error.message === "partial"
      ? "Provider returned a partial page; incomplete results were rejected."
      : "Historical IEX feed is temporarily unavailable.");
  }
}
