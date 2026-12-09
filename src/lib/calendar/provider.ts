/** Server-side provider and daily cache. Never import from browser components. */
import "server-only";
import {reserveFreeProvider} from "../studio/free-provider-quota";
import { unstable_cache } from "next/cache";
import {
  MAX_CALENDAR_BYTES, normalizeEarningsCalendar, restrictCalendarToResearchList, unavailableCalendar, type EarningsCalendar,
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
    if(process.env.RADAR_PRIVATE_SITE_ENABLED!=="true"||!await reserveFreeProvider("alpha-vantage"))return unavailableCalendar("Owner-only provider access or the shared free quota is unavailable.");
    const {getDailyResearchPool}=await import("../studio/daily-research.server");
    const pool=await getDailyResearchPool();
    return fetchEarningsCalendar(process.env,fetch,undefined,pool.candidates.map(c=>c.symbol));
  };
  return process.env.NODE_ENV === "test" ? load() :
    unstable_cache(load, ["radar-earnings-calendar-v2", day], { revalidate: 86_400 })();
});
export async function getEarningsCalendar(): Promise<EarningsCalendar> {
  if (process.env.RADAR_PRIVATE_SITE_ENABLED !== "true" || !providerKey(process.env)) return unavailableCalendar(DISABLED_REASON);
  const now = new Date();
  const result = await daily(now);
  // Never show stale cached data as today's feed.
  if (result.retrievedAt && result.retrievedAt.slice(0, 10) !== new Date().toISOString().slice(0, 10))
    return unavailableCalendar("The calendar snapshot is not from the current UTC day. No report dates were inferred.");
  return result;
}
