/** Fixed, price-only daily discovery outside the curated research universe.
 * Only normalized identities and derived comparisons are cached; no raw bars.
 */
import { unstable_cache } from "next/cache";
import { researchSymbols } from "../data/seed";
import { getSecDiscoveryCatalog, SEC_DISCOVERY_SOURCE, SEC_DISCOVERY_URL, type SecCatalog, type SecListingAssociation } from "../sec/discovery-catalog";
import { normalizeDailyBars, PERFORMANCE_SOURCE } from "./performance";

export const MARKET_DISCOVERY_LIMIT = 40;
const BENCHMARK = "SPY";
const MAX_RESPONSE_BYTES = 512 * 1024;
const DAY = 86_400_000;
const NY_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const dateMs = (date: string) => Date.parse(`${date}T00:00:00Z`);
const shiftDays = (date: string, count: number) => new Date(dateMs(date) + count * DAY).toISOString().slice(0, 10);
const excluded = new Set<string>([...researchSymbols, BENCHMARK]);
type Env = Record<string, string | undefined>;

export type MarketDiscoveryRow = SecListingAssociation & {
  status: "ok" | "unavailable";
  latestClose: number | null;
  returnPercent: number | null;
  relativePercentPoints: number | null;
  reason: string | null;
};
export type MarketDiscoveryResult = {
  status: "ok" | "partial" | "unavailable";
  source: typeof PERFORMANCE_SOURCE;
  catalogSource: typeof SEC_DISCOVERY_SOURCE;
  catalogSourceUrl: typeof SEC_DISCOVERY_URL;
  catalogRetrievedAt: string | null;
  adjustmentMethod: "split";
  currency: "USD";
  benchmark: typeof BENCHMARK;
  sampleDate: string;
  asOf: string | null;
  previousSession: string | null;
  lastObservedSession: string | null;
  ageDays: number | null;
  retrievedAt: string | null;
  benchmarkReturn: number | null;
  reason: string | null;
  coverage: {
    catalogAssociations: number | null;
    eligibleAssociations: number | null;
    sampled: number;
    aligned: number;
    unavailable: number;
    estimatedRotationDays: number | null;
  };
  rows: MarketDiscoveryRow[];
};

function enabled(env: Env): boolean {
  return env.ALPACA_HISTORY_ENABLED === "true" && Boolean(env.ALPACA_API_KEY && env.ALPACA_API_SECRET);
}
function previousWeekday(date: string): string {
  let day = shiftDays(date, -1);
  while ([0, 6].includes(new Date(dateMs(day)).getUTCDay())) day = shiftDays(day, -1);
  return day;
}

/** A stable sequence of windows through sorted eligible associations, including
 * wraparound. Only a fixed New York calendar day controls selection, not a request.
 * A changing SEC catalog may move the window or repeat associations. */
export function selectDailyCohort(catalog: SecCatalog, sampleDate: string): { eligibleCount: number; cohort: SecListingAssociation[] } {
  const eligible = catalog.records.filter(row => !excluded.has(row.symbol)).sort((a, b) => a.symbol.localeCompare(b.symbol, "en-US"));
  if (!eligible.length) return { eligibleCount: 0, cohort: [] };
  const elapsedDays = Math.floor(dateMs(sampleDate) / DAY);
  const start = ((elapsedDays * MARKET_DISCOVERY_LIMIT) % eligible.length + eligible.length) % eligible.length;
  const count = Math.min(eligible.length, MARKET_DISCOVERY_LIMIT);
  const cohort = Array.from({ length: count }, (_, index) => eligible[(start + index) % eligible.length]);
  return { eligibleCount: eligible.length, cohort };
}

function empty(sampleDate: string, reason: string): MarketDiscoveryResult {
  return {
    status: "unavailable", source: PERFORMANCE_SOURCE, catalogSource: SEC_DISCOVERY_SOURCE, catalogSourceUrl: SEC_DISCOVERY_URL,
    catalogRetrievedAt: null, adjustmentMethod: "split", currency: "USD", benchmark: BENCHMARK, sampleDate,
    asOf: null, previousSession: null, lastObservedSession: null, ageDays: null, retrievedAt: null, benchmarkReturn: null, reason,
    coverage: { catalogAssociations: null, eligibleAssociations: null, sampled: 0, aligned: 0, unavailable: 0, estimatedRotationDays: null }, rows: [],
  };
}
const unavailableRow = (row: SecListingAssociation, reason: string): MarketDiscoveryRow => ({ ...row, status: "unavailable", latestClose: null, returnPercent: null, relativePercentPoints: null, reason });

async function limitedJson(response: Response): Promise<unknown> {
  const length = response.headers.get("content-length");
  if (!response.ok || !response.body || (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_RESPONSE_BYTES))) {
    await response.body?.cancel();
    throw new Error("Invalid response");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const chunks: string[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) throw Error("Oversized response");
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return JSON.parse(chunks.join("")) as unknown;
  } catch {
    await reader.cancel().catch(() => {});
    throw new Error("Invalid response");
  } finally { reader.releaseLock(); }
}

/** Fetch one bounded page of historical IEX bars and calculate only aligned
 * split-adjusted price changes. No retries, pagination, intraday/order endpoint,
 * dividends, security-type inference, score or trading recommendation. */
export async function buildMarketDiscovery(now: Date, env: Env = process.env, fetcher: typeof fetch = fetch): Promise<MarketDiscoveryResult> {
  const sampleDate = NY_DATE.format(now);
  if (!enabled(env)) return empty(sampleDate, "Historical IEX data is not enabled or authorized. No market-data request was made.");
  let catalog: SecCatalog;
  try {
    const result = await getSecDiscoveryCatalog();
    if (result.status !== "ok") return empty(sampleDate, "SEC listing associations are unavailable. No market-data request was made.");
    catalog = result.catalog;
  } catch { return empty(sampleDate, "SEC listing associations are unavailable. No market-data request was made."); }
  const { eligibleCount, cohort } = selectDailyCohort(catalog, sampleDate);
  const unavailable = empty(sampleDate, "No eligible discovery associations are available today.");
  unavailable.catalogRetrievedAt = catalog.retrievedAt;
  unavailable.coverage = { catalogAssociations: catalog.coverage.eligibleCount, eligibleAssociations: eligibleCount,
    sampled: cohort.length, aligned: 0, unavailable: cohort.length,
    estimatedRotationDays: eligibleCount ? Math.ceil(eligibleCount / MARKET_DISCOVERY_LIMIT) : null };
  if (!cohort.length) return unavailable;
  const fail = (reason: string, lastObservedSession: string | null = null): MarketDiscoveryResult => ({
    ...unavailable, reason, lastObservedSession,
    ageDays: lastObservedSession === null ? null : (dateMs(sampleDate) - dateMs(lastObservedSession)) / DAY,
    rows: cohort.map(row => unavailableRow(row, reason)).sort((a, b) => a.symbol.localeCompare(b.symbol, "en-US")),
  });
  const symbols = [...cohort.map(row => row.symbol), BENCHMARK].sort();
  // Exclude current New York day, even after closing. Previous weekday is a
  // deliberately conservative freshness guard, not an exchange holiday calendar.
  const end = shiftDays(sampleDate, -1);
  const start = shiftDays(end, -9);
  const url = new URL("https://data.alpaca.markets/v2/stocks/bars");
  for (const [key, value] of Object.entries({
    symbols: symbols.join(","), timeframe: "1Day", start: `${start}T00:00:00Z`, end: `${end}T23:59:59Z`,
    feed: "iex", adjustment: "split", currency: "USD", sort: "asc", limit: "1000",
  })) url.searchParams.set(key, value);
  let bars: Record<string, unknown>;
  try {
    const response = await fetcher(url, { headers: { "APCA-API-KEY-ID": env.ALPACA_API_KEY!, "APCA-API-SECRET-KEY": env.ALPACA_API_SECRET!, Accept: "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8_000) });
    const payload = await limitedJson(response);
    unavailable.retrievedAt = new Date().toISOString();
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid response");
    const page = payload as { bars?: unknown; next_page_token?: unknown };
    if (page.next_page_token !== undefined && page.next_page_token !== null && page.next_page_token !== "") return fail("The provider returned a partial page. The sample was rejected rather than fetching more pages.");
    if (!page.bars || typeof page.bars !== "object" || Array.isArray(page.bars) || Object.keys(page.bars).some(symbol => !symbols.includes(symbol))) throw new Error("Invalid response");
    bars = page.bars as Record<string, unknown>;
  } catch { return fail("The bounded historical IEX request was unavailable or malformed. No observations were inferred."); }
  const getBars = (symbol: string) => {
    const rows = normalizeDailyBars(Object.hasOwn(bars, symbol) ? bars[symbol] : [], start, end);
    if (rows.length > 10 || rows.some(row => row.volume <= 0)) throw new Error("Invalid observations");
    return rows;
  };
  let reference;
  try { reference = getBars(BENCHMARK); }
  catch { return fail("SPY returned invalid daily observations. Comparable price changes are unavailable."); }
  const latest = reference.at(-1);
  const previous = reference.at(-2);
  if (!latest || !previous || latest.date !== previousWeekday(sampleDate) || (dateMs(latest.date) - dateMs(previous.date)) > 4 * DAY) {
    return fail("Two sufficiently recent SPY reference sessions are unavailable. A market holiday or missing IEX bars may explain the gap.", latest?.date ?? null);
  }
  const benchmarkReturn = (latest.close / previous.close - 1) * 100;
  if (!Number.isFinite(benchmarkReturn)) return fail("SPY price comparison was invalid.", latest.date);
  const rows = cohort.map(row => {
    try {
      const observations = getBars(row.symbol);
      const a = observations.at(-2);
      const b = observations.at(-1);
      if (!a || !b || a.date !== previous.date || b.date !== latest.date) return unavailableRow(row, "Missing or unaligned daily IEX observations.");
      const returnPercent = (b.close / a.close - 1) * 100;
      const relativePercentPoints = returnPercent - benchmarkReturn;
      if (![returnPercent, relativePercentPoints].every(Number.isFinite)) return unavailableRow(row, "Invalid price comparison.");
      return { ...row, status: "ok" as const, latestClose: b.close, returnPercent, relativePercentPoints, reason: null };
    } catch { return unavailableRow(row, "Invalid daily IEX observations."); }
  }).sort((a, b) => (b.returnPercent ?? -Infinity) - (a.returnPercent ?? -Infinity) || a.symbol.localeCompare(b.symbol, "en-US"));
  const aligned = rows.filter(row => row.status === "ok").length;
  return {
    ...unavailable, status: aligned === rows.length ? "ok" : aligned > 0 ? "partial" : "unavailable",
    asOf: latest.date, previousSession: previous.date, lastObservedSession: latest.date,
    ageDays: (dateMs(sampleDate) - dateMs(latest.date)) / DAY,
    benchmarkReturn, reason: aligned === rows.length ? null : "Some sampled associations lack valid observations for both reference sessions.",
    coverage: { ...unavailable.coverage, aligned, unavailable: rows.length - aligned }, rows,
  };
}

/** Same-day calls share one pending/settled result within a warm instance. On
 * production, Next's shared Data Cache stores a single daily derived snapshot.
 * A concurrent cross-instance cold-cache miss may still duplicate the bounded
 * batch; cache failures do not trigger a direct uncached fallback. */
export function createDailyMarketDiscoveryLoader(refresh: (date: Date) => Promise<MarketDiscoveryResult>): (date: Date) => Promise<MarketDiscoveryResult> {
  let warm: { day: string; result: Promise<MarketDiscoveryResult> } | null = null;
  return (date: Date) => {
    const day = NY_DATE.format(date);
    if (warm?.day === day) return warm.result;
    const result = Promise.resolve().then(() => refresh(date)).then(snapshot => snapshot.sampleDate === day ? snapshot : empty(day, "Daily discovery cache returned a mismatched date.")).catch(() => empty(day, "Daily discovery cache is temporarily unavailable."));
    warm = { day, result };
    return result;
  };
}
const load = createDailyMarketDiscoveryLoader(date => process.env.NODE_ENV === "test"
  ? buildMarketDiscovery(date)
  : unstable_cache(() => buildMarketDiscovery(date), ["market-discovery-price-only-v1", NY_DATE.format(date)], { revalidate: 86400 })());

/** Daily scheduler/public route use the same output; no caller-selected symbols,
 * dates, refresh switches, credentials or page tokens. */
export async function getDailyMarketDiscovery(): Promise<MarketDiscoveryResult> {
  const now = new Date();
  if (!enabled(process.env)) return empty(NY_DATE.format(now), "Historical IEX data is not enabled or authorized. No market-data request was made.");
  return load(now);
}
