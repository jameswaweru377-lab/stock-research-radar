/** Server-side provider and daily cache. Never import from browser components. */
import "server-only";
import {researchSymbols} from "../data/seed";
import {reserveFreeProvider} from "../studio/free-provider-quota";
import { unstable_cache } from "next/cache";
import {
  MAX_CALENDAR_BYTES, calendarWindow, normalizeEarningsCalendar, type EarningsRow, restrictCalendarToResearchList, unavailableCalendar, type EarningsCalendar,
} from "./earnings";
type Env = Record<string, string | undefined>;
type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
const DISABLED_REASON = "The optional provider is disabled or has no authorized server-side API key. No external calendar request was made.";
const FETCH_REASON = "The provider calendar is temporarily unavailable, over quota, or failed validation. No report dates were inferred.";

function providerKey(env: Env): string | null {
  const key = env.ALPHA_VANTAGE_API_KEY;
  return env.RADAR_EARNINGS_CALENDAR_ENABLED === "true" && !!key && /^[A-Za-z0-9_-]{8,128}$/.test(key) ? key : null;
}

async function boundedCsv(response: Response): Promise<string> {
  const length = response.headers.get("content-length");
  const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (!response.ok || !response.body || (length && (!/^\d+$/.test(length) || Number(length) > MAX_CALENDAR_BYTES)) ||
      !type || !["text/csv", "application/csv", "text/plain", "application/octet-stream", "application/x-download", "application/vnd.ms-excel"].includes(type)) {
    await response.body?.cancel();
    throw Error("Unexpected provider response.");
  }
  const reader = response.body.getReader(), decoder = new TextDecoder("utf-8", { fatal: true });
  const chunks: string[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_CALENDAR_BYTES) throw Error("Calendar too large.");
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return chunks.join("");
  } catch {
    await reader.cancel().catch(() => {});
    throw Error("Unrecognized provider response.");
  } finally { reader.releaseLock(); }
}

/** Only called when enabled and authorized. No retries, secrets in cache keys,
 * caller-selected URLs, or requests made from the browser. */
export async function fetchEarningsCalendar(env: Env = process.env, fetcher: Fetcher = fetch, now?: Date, additionalSymbols:readonly string[]=[]): Promise<EarningsCalendar> {
  const key = providerKey(env);
  if (!key) return unavailableCalendar(DISABLED_REASON);
  try {
    const url = new URL("https://www.alphavantage.co/query");
    url.searchParams.set("function", "EARNINGS_CALENDAR");
    url.searchParams.set("horizon", "3month");
    url.searchParams.set("apikey", key);
    const response = await fetcher(url.toString(), {
      headers: { Accept: "text/csv" }, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(8_000),
    });
    const csv = await boundedCsv(response);
    if (csv.includes(key)) throw Error("Unexpected provider response.");
    return restrictCalendarToResearchList(normalizeEarningsCalendar(csv, (now ?? new Date()).toISOString()),additionalSymbols);
  } catch {
    // Transport exceptions may contain a URL with the API key. Never log or expose them.
    return unavailableCalendar(FETCH_REASON);
  }
}

const FINNHUB_REASON = "The calendar could not be loaded from Finnhub today (switched off, over quota or failed validation). No report dates were inferred.";
export const finnhubCalendarKey = (env: Env): string | null => {
  const key = env.FINNHUB_API_KEY;
  return env.RADAR_PRIVATE_SITE_ENABLED === "true" && env.RADAR_FINNHUB_ENABLED === "true" && !!key && /^[A-Za-z0-9_-]{8,128}$/.test(key) ? key : null;
};
/** A company whose own sales estimate is $3B or more for the quarter counts as big enough to follow. */
const bigSales = (value: unknown) => typeof value === "number" && value >= 3e9;
const hours: Record<string, string> = { bmo: "before the open", amc: "after the close", dmh: "during trading" };
/** Finnhub's market-wide earnings calendar for the next three months, kept to the symbols we care about (research list, strong companies, daily pool). One request per day. */
export async function fetchFinnhubEarnings(env: Env, fetcher: Fetcher, now: Date, wanted: ReadonlySet<string>): Promise<EarningsCalendar> {
  const key = finnhubCalendarKey(env);
  if (!key) return unavailableCalendar(DISABLED_REASON);
  try {
    const window = calendarWindow(now), day = 86_400_000, start = Date.parse(window.start + "T00:00:00Z"), end = Date.parse(window.end + "T00:00:00Z");
    // Finnhub answers at most 1,500 rows a request, so ask for 3 days at a time (about 30 requests, once a day).
    const slices: [string, string][] = [];
    for (let from = start; from <= end; from += 3 * day) slices.push([new Date(from).toISOString().slice(0, 10), new Date(Math.min(end, from + 2 * day)).toISOString().slice(0, 10)]);
    const all: unknown[] = []; let failed = 0;
    for (let i = 0; i < slices.length; i += 5) await Promise.all(slices.slice(i, i + 5).map(async ([from, to]) => {
      try {
        const url = new URL("https://finnhub.io/api/v1/calendar/earnings");
        url.searchParams.set("from", from); url.searchParams.set("to", to); url.searchParams.set("international", "false");
        const response = await fetcher(url.toString(), { headers: { Accept: "application/json", "X-Finnhub-Token": key }, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(10_000) });
        if (!response.ok) throw Error("status " + response.status);
        const raw = await response.json() as { earningsCalendar?: unknown };
        if (!Array.isArray(raw.earningsCalendar) || raw.earningsCalendar.length > 5_000) throw Error("shape");
        all.push(...raw.earningsCalendar);
      } catch { failed++; }
    }));
    if (failed === slices.length) throw Error("Finnhub did not answer.");
    const raw = { earningsCalendar: all };
    const seen = new Set<string>(), rows: EarningsRow[] = [];
    for (const r of raw.earningsCalendar as Record<string, unknown>[]) {
      const symbol = r?.symbol, date = r?.date;
      if (typeof symbol !== "string" || !/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol) || typeof date !== "string" || !(wanted.has(symbol) || bigSales(r.revenueEstimate)) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < window.start || date > window.end || seen.has(symbol + date)) continue;
      seen.add(symbol + date);
      const quarter = Number.isInteger(r.quarter) && (r.quarter as number) >= 1 && (r.quarter as number) <= 4 ? (r.quarter as number) : undefined;
      rows.push({ symbol, name: symbol, reportDate: date, fiscalDateEnding: null, status: "expected", quarter, timing: typeof r.hour === "string" ? hours[r.hour] : undefined });
    }
    return { source: "Finnhub Earnings Calendar", sourceUrl: "https://finnhub.io/docs/api/earnings-calendar", sourceKind: "provider estimates", status: failed ? "partial" : "ok", reason: (failed ? failed + " of " + slices.length + " date ranges could not be loaded, so some dates may be missing. " : "") + "Dates are provider estimates until the company confirms them. Covers our research list, strong companies, the daily discovery group and companies expecting $3B or more in quarterly sales.",
      retrievedAt: now.toISOString(), window, rows, coverage: { sourceRows: raw.earningsCalendar.length, validatedRows: rows.length, rejectedRows: 0, duplicateRows: 0, researchRows: rows.length } };
  } catch (error) { return unavailableCalendar(FINNHUB_REASON + (error instanceof Error && /^Finnhub /.test(error.message) ? " " + error.message : "")); }
}

export function createDailyCalendarService(load: (day: string) => Promise<EarningsCalendar>) {
  let warm: { day: string; promise: Promise<EarningsCalendar> } | null = null;
  return (now = new Date()): Promise<EarningsCalendar> => {
    const day = now.toISOString().slice(0, 10);
    if (warm?.day === day) return warm.promise;
    const promise = Promise.resolve().then(() => load(day)).catch(() => unavailableCalendar(FETCH_REASON));
    warm = { day, promise };
    return promise;
  };
}

// Shared Next Data Cache keyed by UTC day; only normalized research-list rows
// and safe status data are persisted, never the raw response or credentials.
// No retry per warm instance within the same day even when unavailable. A cold
// multi-instance miss may race; this cache is not a distributed atomic quota gate.
const daily = createDailyCalendarService(async day => {
  const load = async () => {
    if(!await reserveFreeProvider("finnhub"))return unavailableCalendar("The shared free quota is unavailable.");
    const {getDailyResearchPool}=await import("../studio/daily-research.server");
    const {readStrongSet}=await import("../market/listing-snapshot.server");
    const [pool,strong]=await Promise.all([getDailyResearchPool(),readStrongSet().catch(()=>[] as string[])]);
    return fetchFinnhubEarnings(process.env,fetch,new Date(),new Set([...researchSymbols,...pool.candidates.map(c=>c.symbol),...strong]));
  };
  return process.env.NODE_ENV === "test" ? load() :
    unstable_cache(load, ["radar-earnings-calendar-v5", day], { revalidate: 86_400 })();
});
export async function getEarningsCalendar(): Promise<EarningsCalendar> {
  if (!finnhubCalendarKey(process.env)) return unavailableCalendar(DISABLED_REASON);
  const now = new Date();
  const result = await daily(now);
  // Never show stale cached data as today's feed.
  if (result.retrievedAt && result.retrievedAt.slice(0, 10) !== new Date().toISOString().slice(0, 10))
    return unavailableCalendar("The calendar snapshot is not from the current UTC day. No report dates were inferred.");
  return result;
}
