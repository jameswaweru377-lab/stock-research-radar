/** Bounded SEC EDGAR discovery. Listing associations are not security-type or trading eligibility evidence.
 * Source documented at https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data
 */
import { unstable_cache } from "next/cache";
import { assertSecUserAgent } from "./client";
import { createSharedSecLimiter, sharedSecLimiterConfigured } from "./shared-limiter";

import {SEC_DISCOVERY_URL,DISCOVERY_LIMIT,normalizeSecCatalog,type SecCatalog,type SecCatalogResult,type SecListingAssociation} from "./discovery-catalog-data";
export * from "./discovery-catalog-data";
const MAX_SOURCE_BYTES=2*1024*1024;
const MAX_NORMALIZED_BYTES=1_800_000;
const MAX_QUERY=80;
type Env=Record<string,string|undefined>;
export function parseDiscoveryQuery(value: string | null): string | null {
  if (value === null || value.length > MAX_QUERY + 2 || /[\u0000-\u001F\u007F]/.test(value)) return null;
  const normalized = value.trim().replace(/\s+/g, " ");
  return normalized.length >= 2 && normalized.length <= MAX_QUERY && /[\p{L}\p{N}]/u.test(normalized) ? normalized : null;
}
export function searchSecCatalog(catalog: SecCatalog, query: string): { matches: number; results: SecListingAssociation[] } {
  const parsed = parseDiscoveryQuery(query);
  if (!parsed) return { matches: 0, results: [] };
  const needle = parsed.toLocaleUpperCase("en-US");
  const matches: { row: SecListingAssociation; relevance: number }[] = [];
  for (const row of catalog.records) {
    const name = row.name.toLocaleUpperCase("en-US");
    const relevance = row.symbol === needle ? 0 : row.symbol.startsWith(needle) ? 1 : name === needle ? 2 : name.startsWith(needle) ? 3
      : row.symbol.includes(needle) ? 4 : name.includes(needle) ? 5 : null;
    if (relevance !== null) matches.push({ row, relevance });
  }
  matches.sort((a, b) => a.relevance - b.relevance || a.row.symbol.localeCompare(b.row.symbol, "en-US"));
  return { matches: matches.length, results: matches.slice(0, DISCOVERY_LIMIT).map(item => item.row) };
}
export function secFilingUrl(cik: string): string | null {
  if (!/^\d{10}$/.test(cik) || Number(cik) <= 0) return null;
  const url = new URL("https://www.sec.gov/edgar/browse/");
  url.searchParams.set("CIK", String(Number(cik)));
  url.searchParams.set("owner", "exclude");
  return url.toString();
}

async function boundedJson(response: Response): Promise<unknown> {
  const length = response.headers.get("content-length");
  if (!response.body || (length && (!/^\d+$/.test(length) || Number(length) > MAX_SOURCE_BYTES))) {
    await response.body?.cancel();
    throw Error("SEC discovery catalog exceeded the size limit.");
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
      if (bytes > MAX_SOURCE_BYTES) throw Error("SEC discovery catalog exceeded the size limit.");
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return JSON.parse(chunks.join("")) as unknown;
  } catch {
    await reader.cancel().catch(() => {});
    throw Error("SEC discovery catalog was oversized or malformed.");
  } finally { reader.releaseLock(); }
}

/** Exactly one official request per refresh and only after the cross-instance
 * shared gate grants permission. No retries or direct fallback on rate limits.
 * The raw bulk response is never written to disk or framework fetch cache.
 */
export async function fetchSecDiscoveryCatalog(env: Env = process.env, fetcher: typeof fetch = fetch): Promise<SecCatalog> {
  if (!sharedSecLimiterConfigured(env)) throw Error("SEC discovery requires the shared request limiter.");
  const userAgent = assertSecUserAgent(env.SEC_USER_AGENT);
  await createSharedSecLimiter(env, fetcher)();
  const response = await fetcher(SEC_DISCOVERY_URL, {
    headers: { "User-Agent": userAgent, Accept: "application/json" },
    cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) { await response.body?.cancel(); throw Error("SEC discovery catalog temporarily unavailable."); }
  const catalog = normalizeSecCatalog(await boundedJson(response), new Date().toISOString());
  if (Buffer.byteLength(JSON.stringify(catalog), "utf8") > MAX_NORMALIZED_BYTES) throw Error("Normalized SEC catalog is too large to cache safely.");
  return catalog;
}

// Cache normalized, public association rows (not the raw provider payload) once per
// UTC day. Same-day warm instances coalesce concurrent requests. On errors, retry
// no more than once a minute per instance; never serve stale rows as current.
let warmCatalog: { day: string; catalog: SecCatalog } | null = null;
let pending: { day: string; promise: Promise<SecCatalog> } | null = null;
let retryAfter = 0;
export async function getSecDiscoveryCatalog(): Promise<SecCatalogResult> {
  if (!sharedSecLimiterConfigured()) return { status: "unavailable", reason: "SEC discovery needs the configured shared request limiter. No SEC request was made." };
  try { assertSecUserAgent(process.env.SEC_USER_AGENT); }
  catch { return { status: "unavailable", reason: "SEC discovery needs a monitored contact in SEC_USER_AGENT. No SEC request was made." }; }
  const day = new Date().toISOString().slice(0, 10);
  if (warmCatalog?.day === day) return { status: "ok", catalog: warmCatalog.catalog };
  const unavailable: SecCatalogResult = { status: "unavailable", reason: "The SEC discovery catalog is temporarily unavailable. No associations were inferred." };
  if (Date.now() < retryAfter) return unavailable;
  try {
    let request: Promise<SecCatalog>;
    if (pending?.day === day) request = pending.promise;
    else {
      const load = () => fetchSecDiscoveryCatalog();
      request = process.env.NODE_ENV === "test" ? load() : unstable_cache(load, ["sec-listed-discovery-v1", day], { revalidate: 86400 })();
      pending = { day, promise: request };
    }
    const catalog = await request;
    if (catalog.retrievedAt.slice(0, 10) !== day && catalog.retrievedAt.slice(0, 10) !== new Date().toISOString().slice(0, 10)) return unavailable;
    warmCatalog = { day: catalog.retrievedAt.slice(0, 10), catalog };
    return { status: "ok", catalog };
  } catch {
    retryAfter = Date.now() + 60_000;
    return unavailable;
  } finally {
    if (pending?.day === day) pending = null;
  }
}
