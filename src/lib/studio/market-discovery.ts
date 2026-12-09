/** Full-catalog, price-only daily US market discovery.
 * Only normalized identities and derived comparisons are cached; no raw bars.
 */
import { unstable_cache } from "next/cache";
import { gzipSync, gunzipSync } from "node:zlib";
import { getSecDiscoveryCatalog, SEC_DISCOVERY_SOURCE, SEC_DISCOVERY_URL, type SecCatalog, type SecListingAssociation } from "../sec/discovery-catalog";
import { dailyMarketMetrics, type DailyMarketMetrics } from "./market-table-metrics";
import { normalizeDailyBars } from "./performance";

export const MARKET_DISCOVERY_SOURCE = "Alpaca SIP daily" as const;
export const MAX_DISCOVERY_ASSOCIATIONS = 30_000;
const BENCHMARK = "SPY";
const MAX_GROUP_ASSOCIATIONS = 250; // 251 including SPY; at most 7,530 bars per group.
const MAX_CONCURRENT_GROUPS = 6;
const UNAMBIGUOUS_PROVIDER_SYMBOL = /^[A-Z][A-Z0-9]{0,9}$/;
const MAX_RESPONSE_BYTES = 1536 * 1024;
const DAY = 86_400_000;
const NY_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const dateMs = (date: string) => Date.parse(`${date}T00:00:00Z`);
const shiftDays = (date: string, count: number) => new Date(dateMs(date) + count * DAY).toISOString().slice(0, 10);

type Env = Record<string, string | undefined>;

export type MarketDiscoveryRow = SecListingAssociation & {
  status: "ok" | "unavailable";
  latestClose: number | null;
  retrievedAt: string | null;
  returnPercent: number | null;
  relativePercentPoints: number | null;
  reason: string | null;
  metrics?: DailyMarketMetrics;
  trend?: { weekRelative:number|null; monthRelative:number|null };
};
export type MarketDiscoveryResult = {
  status: "ok" | "partial" | "unavailable";
  source: typeof MARKET_DISCOVERY_SOURCE;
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
    requestedGroups: number;
    referenceGroups: number;
    failedGroups: number;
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

/** Every eligible association is considered on each scan. SPY is queried in
 * every batch as the common reference, rather than ranked against itself. */
export function selectDailyCohort(catalog: SecCatalog, sampleDate: string): { eligibleCount: number; cohort: SecListingAssociation[] } {
  if (!Number.isFinite(dateMs(sampleDate))) throw Error("Invalid scan date.");
  const cohort = catalog.records.filter(row => row.symbol !== BENCHMARK).sort((a, b) => a.symbol.localeCompare(b.symbol, "en-US"));
  return { eligibleCount: cohort.length, cohort };
}

function empty(sampleDate: string, reason: string): MarketDiscoveryResult {
  return {
    status: "unavailable", source: MARKET_DISCOVERY_SOURCE, catalogSource: SEC_DISCOVERY_SOURCE, catalogSourceUrl: SEC_DISCOVERY_URL,
    catalogRetrievedAt: null, adjustmentMethod: "split", currency: "USD", benchmark: BENCHMARK, sampleDate,
    asOf: null, previousSession: null, lastObservedSession: null, ageDays: null, retrievedAt: null, benchmarkReturn: null, reason,
    coverage: { catalogAssociations: null, eligibleAssociations: null, sampled: 0, aligned: 0, unavailable: 0, estimatedRotationDays: null, requestedGroups: 0, referenceGroups: 0, failedGroups: 0 }, rows: [],
  };
}
const unavailableRow = (row: SecListingAssociation, reason: string, retrievedAt: string | null = null): MarketDiscoveryRow => ({ ...row, status: "unavailable", latestClose: null, retrievedAt, returnPercent: null, relativePercentPoints: null, reason });

async function limitedJson(response: Response): Promise<unknown> {
  const length = response.headers.get("content-length");
  if (!response.ok || !response.body || (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_RESPONSE_BYTES))) {
    await response.body?.cancel().catch(() => {});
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
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally { reader.releaseLock(); }
}

type GroupReference = { asOf: string; previousSession: string; previousClose: number; latestClose: number; benchmarkReturn: number; trendReference: string };
type DiscoveryGroup = { reference: GroupReference | null; lastObservedSession: string | null; retrievedAt: string | null; reason: string | null; rows: MarketDiscoveryRow[] };
const newest = (dates: (string | null)[]) => dates.filter((date): date is string => Boolean(date)).sort().at(-1) ?? null;
function httpFailure(status: number): string {
  if (status === 401 || status === 403) return `SIP data authorization was rejected (HTTP ${status}).`;
  if (status === 429) return "SIP provider rate limit reached (HTTP 429).";
  if (status >= 500) return `SIP provider service unavailable (HTTP ${status}).`;
  return `SIP request rejected (HTTP ${status}).`;
}
function timedOut(error: unknown, signal: AbortSignal): boolean {
  return signal.aborted || (error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name));
}

/** One isolated, read-only group request. Its reference and retrieval timestamp
 * are kept separate until all usable SPY groups have agreed. */
async function loadGroup(cohort: SecListingAssociation[], sampleDate: string, env: Env, fetcher: typeof fetch): Promise<DiscoveryGroup> {
  const symbols = [...cohort.map(row => row.symbol), BENCHMARK].sort();
  const end = shiftDays(sampleDate, -1);
  const start = shiftDays(end, -39);
  const url = new URL("https://data.alpaca.markets/v2/stocks/bars");
  for (const [key, value] of Object.entries({
    symbols: symbols.join(","), timeframe: "1Day", start: `${start}T00:00:00Z`, end: `${end}T23:59:59Z`,
    feed: "sip", adjustment: "split", currency: "USD", sort: "asc", limit: "10000",
  })) url.searchParams.set(key, value);
  let retrievedAt: string | null = null;
  const fail = (reason: string, lastObservedSession: string | null = null): DiscoveryGroup => ({
    reference: null, retrievedAt, reason, lastObservedSession,
    rows: cohort.map(row => unavailableRow(row, reason, retrievedAt)),
  });
  const signal = AbortSignal.timeout(8_000);
  let response: Response;
  try {
    response = await fetcher(url, { headers: { "APCA-API-KEY-ID": env.ALPACA_API_KEY!, "APCA-API-SECRET-KEY": env.ALPACA_API_SECRET!, Accept: "application/json" }, cache: "no-store", redirect: "manual", signal });
  } catch (error) { return fail(timedOut(error, signal) ? "Historical SIP request timed out." : "Historical SIP provider connection failed."); }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    return fail(httpFailure(response.status));
  }
  let payload: unknown;
  try { payload = await limitedJson(response); retrievedAt = new Date().toISOString(); }
  catch (error) { return fail(timedOut(error, signal) ? "Historical SIP response timed out." : "Historical SIP response was malformed or oversized."); }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return fail("Historical SIP response had an invalid shape.");
  const page = payload as { bars?: unknown; next_page_token?: unknown };
  if (page.next_page_token !== undefined && page.next_page_token !== null && page.next_page_token !== "") return fail("SIP returned a partial page; no further pages were requested.");
  if (!page.bars || typeof page.bars !== "object" || Array.isArray(page.bars) || Object.keys(page.bars).some(symbol => !symbols.includes(symbol))) return fail("Historical SIP response had an invalid symbol or shape.");
  const bars = page.bars as Record<string, unknown>;
  const getBars = (symbol: string) => {
    const rows = normalizeDailyBars(Object.hasOwn(bars, symbol) ? bars[symbol] : [], start, end);
    if (rows.length > 30 || rows.some(row => row.volume <= 0)) throw new Error("Invalid observations");
    return rows;
  };
  let reference;
  try { reference = getBars(BENCHMARK); }
  catch { return fail("SPY returned invalid daily observations."); }
  const latest = reference.at(-1);
  const previous = reference.at(-2);
  if (!latest || !previous || latest.date !== previousWeekday(sampleDate) || (dateMs(latest.date) - dateMs(previous.date)) > 4 * DAY) {
    return fail("Two sufficiently recent SPY reference sessions are unavailable. A market holiday or missing SIP bars may explain the gap.", latest?.date ?? null);
  }
  const benchmarkReturn = (latest.close / previous.close - 1) * 100;
  if (!Number.isFinite(benchmarkReturn)) return fail("SPY price comparison was invalid.", latest.date);
  // Use the same observed SPY dates on each window; no interpolation.
  const anchor=(days:number)=>reference.findLast(r=>r.date<=shiftDays(latest.date,-days)&&dateMs(shiftDays(latest.date,-days))-dateMs(r.date)<=4*DAY);
  const week=anchor(7),month=anchor(31)??anchor(30);
  const trendReference=JSON.stringify([week?.date,week?.close,month?.date,month?.close]);
  const rows = cohort.map(row => {
    try {
      const observations = getBars(row.symbol);
      const a = observations.at(-2);
      const b = observations.at(-1);
      if (!a || !b || a.date !== previous.date || b.date !== latest.date) return unavailableRow(row, "Missing or unaligned daily SIP observations.", retrievedAt);
      const returnPercent = (b.close / a.close - 1) * 100;
      const relativePercentPoints = returnPercent - benchmarkReturn;
      if (![returnPercent, relativePercentPoints].every(Number.isFinite)) return unavailableRow(row, "Invalid price comparison.", retrievedAt);
      const relative=(anchor:typeof week)=>{
        const prior=anchor&&observations.find(r=>r.date===anchor.date);
        return prior&&anchor?Number(((b.close/prior.close-latest.close/anchor.close)*100).toFixed(4)):null;
      };
      return { ...row, status: "ok" as const, latestClose: b.close, retrievedAt, returnPercent, relativePercentPoints, reason: null, metrics:dailyMarketMetrics(observations,reference,retrievedAt!,week?.date,month?.date),trend:{weekRelative:relative(week),monthRelative:relative(month)} };
    } catch { return unavailableRow(row, "Invalid daily SIP observations.", retrievedAt); }
  });
  return { reference: { asOf: latest.date, previousSession: previous.date, previousClose: previous.close, latestClose: latest.close, benchmarkReturn,trendReference }, lastObservedSession: latest.date, retrievedAt, reason: null, rows };
}

/** All eligible associations in bounded historical SIP groups, independently validated, without
 * retries or pagination. All valid groups must agree on SPY session dates and
 * closes; failed groups cannot contaminate aligned observations. */
export async function buildMarketDiscovery(now: Date, env: Env = process.env, fetcher: typeof fetch = fetch): Promise<MarketDiscoveryResult> {
  const sampleDate = NY_DATE.format(now);
  if (!enabled(env)) return empty(sampleDate, "Historical SIP data is not enabled or authorized. No market-data request was made.");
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
    estimatedRotationDays: eligibleCount ? 1 : null,
    requestedGroups: 0, referenceGroups: 0, failedGroups: 0 };
  if (!cohort.length) return unavailable;
  // SEC/provider punctuation differs across listings. Until a verified mapping
  // is available, retain those catalog associations as explicitly unavailable.
  const eligibleSymbols = cohort.filter(row => UNAMBIGUOUS_PROVIDER_SYMBOL.test(row.symbol));
  const unmapped = cohort.filter(row => !UNAMBIGUOUS_PROVIDER_SYMBOL.test(row.symbol)).map(row => unavailableRow(row, "No verified provider symbol mapping for this SEC ticker."));
  const groups = Array.from({ length: Math.ceil(eligibleSymbols.length / MAX_GROUP_ASSOCIATIONS) }, (_, index) => eligibleSymbols.slice(index * MAX_GROUP_ASSOCIATIONS, (index + 1) * MAX_GROUP_ASSOCIATIONS));
  // A bounded worker pool avoids burst traffic. The validated SEC source is capped
  // at 30,000 associations, so at most 120 requests are needed per scan.
  if (cohort.length > MAX_DISCOVERY_ASSOCIATIONS) return empty(sampleDate, "SEC catalog exceeded the validated scan safety limit.");
  const results: DiscoveryGroup[] = [];
  let requestedGroups = 0;
  for (let index = 0; index < groups.length; index += MAX_CONCURRENT_GROUPS) {
    const batch = groups.slice(index, index + MAX_CONCURRENT_GROUPS);
    requestedGroups += batch.length;
    results.push(...await Promise.all(batch.map(group => loadGroup(group, sampleDate, env, fetcher))));
    // Do not keep calling after an entitlement or provider throttling rejection.
    if (results.some(result => result.reason?.includes("rate limit") || result.reason?.includes("authorization"))) {
      for (const group of groups.slice(index + MAX_CONCURRENT_GROUPS)) {
        const reason = "Provider request budget or authorization unavailable; group not requested.";
        results.push({ reference: null, retrievedAt: null, lastObservedSession: null, reason, rows: group.map(row => unavailableRow(row, reason)) });
      }
      break;
    }
  }
  const references = results.flatMap(result => result.reference ? [result.reference] : []);
  const benchmark = references[0];
  const disagreement = Boolean(benchmark && references.some(ref => ref.asOf !== benchmark.asOf || ref.previousSession !== benchmark.previousSession || ref.latestClose !== benchmark.latestClose || ref.previousClose !== benchmark.previousClose || ref.trendReference !== benchmark.trendReference));
  const conflictReason = "SPY reference dates or closing prices disagree across provider groups. All comparisons were rejected.";
  const reference = disagreement ? null : benchmark ?? null;
  const rows = [...unmapped, ...results.flatMap(result => disagreement && result.reference
    ? result.rows.map(row => unavailableRow(row, conflictReason, row.retrievedAt))
    : result.rows)].sort((a, b) => (b.returnPercent ?? -Infinity) - (a.returnPercent ?? -Infinity) || a.symbol.localeCompare(b.symbol, "en-US"));
  const aligned = rows.filter(row => row.status === "ok").length;
  const lastObservedSession = newest(results.map(group => group.lastObservedSession));
  const referenceGroups = disagreement ? 0 : references.length;
  const failedGroups = requestedGroups - referenceGroups;
  const failures = [...new Set(results.flatMap(group => group.reason ? [group.reason] : []))];
  const reason = disagreement ? conflictReason : !groups.length ? "No catalog ticker has a verified provider symbol mapping." : !reference
    ? `No provider group returned a usable SPY reference. ${failures.join(" ")}`
    : aligned === rows.length ? null : `Some catalog associations lack comparable observations. ${failedGroups ? `${failedGroups} of ${requestedGroups} requested provider groups failed reference validation. ` : ""}${failures.join(" ")}`.trim();
  return {
    ...unavailable, status: aligned === rows.length ? "ok" : aligned > 0 ? "partial" : "unavailable",
    asOf: reference?.asOf ?? null, previousSession: reference?.previousSession ?? null, lastObservedSession,
    ageDays: lastObservedSession === null ? null : (dateMs(sampleDate) - dateMs(lastObservedSession)) / DAY,
    retrievedAt: newest(results.map(group => group.retrievedAt)),
    benchmarkReturn: reference?.benchmarkReturn ?? null, reason,
    coverage: { ...unavailable.coverage, aligned, unavailable: rows.length - aligned, requestedGroups, referenceGroups, failedGroups }, rows,
  };
}

/** Same-day successful calls share one result within a warm instance. On
 * production, Next's shared Data Cache stores a single daily derived snapshot.
 * A concurrent cross-instance cold-cache miss may still duplicate the bounded
 * group requests; unavailable results use a cooldown before another cached attempt. */
export function createDailyMarketDiscoveryLoader(refresh: (date: Date) => Promise<MarketDiscoveryResult>, clock = Date.now): (date: Date) => Promise<MarketDiscoveryResult> {
  let warm: { day: string; result: Promise<MarketDiscoveryResult>; retryAt: number } | null = null;
  return (date: Date) => {
    const day = NY_DATE.format(date);
    if (warm?.day === day && clock() < warm.retryAt) return warm.result;
    const entry = { day, result: Promise.resolve().then(() => refresh(date)).then(snapshot => snapshot.sampleDate === day ? snapshot : empty(day, "Daily discovery cache returned a mismatched date.")).catch(() => empty(day, "Daily discovery cache is temporarily unavailable.")), retryAt: Infinity };
    warm = entry;
    void entry.result.then(snapshot => {
      if (snapshot.status === "unavailable") entry.retryAt = clock() + 300_000;
    });
    return entry.result;
  };
}

class UnavailableScan extends Error {
  constructor(readonly snapshot: MarketDiscoveryResult) { super("Daily discovery is temporarily unavailable"); }
}
// Compress derived snapshots for the shared cache. Only a result with usable
// observations is stored under the daily key. Transient catalog or provider
// errors are retried at most once per five minutes per warm instance.
const load = createDailyMarketDiscoveryLoader(async date => {
  if (process.env.NODE_ENV === "test") return buildMarketDiscovery(date);
  try {
    const compressed = await unstable_cache(async () => {
      const snapshot = await buildMarketDiscovery(date);
      if (snapshot.status === "unavailable") throw new UnavailableScan(snapshot);
      return gzipSync(JSON.stringify(snapshot)).toString("base64");
    }, ["market-discovery-full-sip-v5", NY_DATE.format(date)], { revalidate: 86400 })();
    return JSON.parse(gunzipSync(Buffer.from(compressed, "base64")).toString("utf8")) as MarketDiscoveryResult;
  } catch (error) {
    if (error instanceof UnavailableScan) return error.snapshot;
    throw error;
  }
});

/** Daily scheduler/public route use the same output; no caller-selected symbols,
 * dates, refresh switches, credentials or page tokens. */
export async function getDailyMarketDiscovery(): Promise<MarketDiscoveryResult> {
  const now = new Date();
  if (!enabled(process.env)) return empty(NY_DATE.format(now), "Historical SIP data is not enabled or authorized. No market-data request was made.");
  return load(now);
}
