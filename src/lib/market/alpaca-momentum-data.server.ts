/** Bounded Alpaca Basic/IEX data adapter for Momentum Radar. No SIP upgrade or paid feed. */
import { unstable_cache } from "next/cache";
import type { MomentumBar } from "./momentum-engine";

export type AlpacaMomentumAsset = { symbol: string; name: string; exchange: string };
export type MomentumUniverseResult = {
  status: "ok" | "unavailable";
  symbols: string[];
  activeUsEquityAssets: number;
  tradableListedAssets: number;
  candidateCount: number;
  excludedCount: number;
  reason: string | null;
};
export type LatestBarsResult = {
  status: "ok" | "unavailable";
  feed: "IEX";
  requestedCount: number;
  freshBars: Record<string, MomentumBar>;
  staleCount: number;
  missingCount: number;
  invalidCount: number;
  batches: number;
  reason: string | null;
};
type Dependencies = { env?: Record<string, string | undefined>; fetcher?: typeof fetch; clock?: () => Date };
const SYMBOL = /^[A-Z][A-Z0-9.-]{0,14}$/;
const LISTED_EXCHANGES = new Set(["NASDAQ", "NYSE", "AMEX", "NYSEAMERICAN", "NYSEARCA", "ARCA", "BATS", "CBOE"]);
const COMMON_EQUITY = /\b(common stock|common shares?|ordinary shares?|ordinary share|american depositary shares?|american depositary receipts?)\b|\bclass\s+[a-z]\s+(?:common\s+)?(?:stock|shares?|ordinary shares?)\s*$/i;
const EXCLUDED_SECURITY = /\b(warrants?|units?|rights?|preferred|etf|etn|fund|trust|notes?|bonds?|debentures?|index|portfolio)\b/i;
const MAX_ASSET_BYTES = 16 * 1024 * 1024;
const MAX_BAR_BYTES = 2 * 1024 * 1024;
const BATCH_SIZE = 300;
const CONCURRENCY = 4;
const emptyUniverse = (reason: string): MomentumUniverseResult => ({
  status: "unavailable", symbols: [], activeUsEquityAssets: 0, tradableListedAssets: 0,
  candidateCount: 0, excludedCount: 0, reason,
});
const emptyBars = (requestedCount: number, batches: number, reason: string): LatestBarsResult => ({
  status: "unavailable", feed: "IEX", requestedCount, freshBars: {}, staleCount: 0,
  missingCount: 0, invalidCount: 0, batches, reason,
});
function credentials(env: Record<string, string | undefined>) {
  const key = env.ALPACA_API_KEY;
  const secret = env.ALPACA_API_SECRET;
  return key && secret ? { key, secret } : null;
}
async function readJson(response: Response, maxBytes: number): Promise<unknown> {
  const length = response.headers.get("content-length");
  if (length !== null && (!/^\d{1,9}$/.test(length) || Number(length) > maxBytes)) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("Alpaca response too large");
  }
  if (!response.body) throw new Error("Alpaca response body missing");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error("Alpaca response too large");
      }
      text += decoder.decode(next.value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text) as unknown;
  } finally {
    reader.releaseLock();
  }
}
function parseAssets(payload: unknown): { assets: AlpacaMomentumAsset[]; active: number; tradable: number } | null {
  if (!Array.isArray(payload) || payload.length > 30_000) return null;
  const rows = payload as unknown[];
  const valid: AlpacaMomentumAsset[] = [];
  let tradable = 0;
  for (const value of rows) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) continue;
    const asset = value as Record<string, unknown>;
    if (asset.status !== "active" || asset.class !== "us_equity") continue;
    if (asset.tradable === true) tradable++;
    const symbol = typeof asset.symbol === "string" ? asset.symbol.toUpperCase() : "";
    const name = typeof asset.name === "string" ? asset.name.trim() : "";
    const exchange = typeof asset.exchange === "string" ? asset.exchange.toUpperCase() : "";
    if (!asset.tradable || !SYMBOL.test(symbol) || !name || !LISTED_EXCHANGES.has(exchange) ||
        !COMMON_EQUITY.test(name) || EXCLUDED_SECURITY.test(name)) continue;
    valid.push({ symbol, name, exchange });
  }
  const unique = new Map<string, AlpacaMomentumAsset>();
  for (const asset of valid) if (!unique.has(asset.symbol)) unique.set(asset.symbol, asset);
  return { assets: [...unique.values()].sort((a, b) => a.symbol.localeCompare(b.symbol)), active: rows.length, tradable };
}
export async function loadAlpacaMomentumUniverse(deps: Dependencies = {}): Promise<MomentumUniverseResult> {
  const env = deps.env ?? process.env;
  const auth = credentials(env);
  if (!auth) return emptyUniverse("Alpaca server credentials are not configured.");
  try {
    const url = new URL("https://paper-api.alpaca.markets/v2/assets");
    url.searchParams.set("status", "active");
    url.searchParams.set("asset_class", "us_equity");
    const response = await (deps.fetcher ?? fetch)(url, {
      method: "GET",
      headers: { "APCA-API-KEY-ID": auth.key, "APCA-API-SECRET-KEY": auth.secret, Accept: "application/json" },
      cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return emptyUniverse(response.status === 401 || response.status === 403 ? "Alpaca rejected the configured asset-directory credentials." : "Alpaca asset-directory request failed.");
    }
    const parsed = parseAssets(await readJson(response, MAX_ASSET_BYTES));
    if (!parsed) return emptyUniverse("Alpaca returned an invalid active-equity directory.");
    return {
      status: "ok", symbols: parsed.assets.map(asset => asset.symbol),
      activeUsEquityAssets: parsed.active, tradableListedAssets: parsed.tradable,
      candidateCount: parsed.assets.length, excludedCount: Math.max(0, parsed.active - parsed.assets.length), reason: null,
    };
  } catch {
    return emptyUniverse("Alpaca active-equity directory is temporarily unavailable.");
  }
}
function parseBar(value: unknown): MomentumBar | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const bar = value as Record<string, unknown>;
  const timestamp = typeof bar.t === "string" ? bar.t : "";
  const open = bar.o, high = bar.h, low = bar.l, close = bar.c, volume = bar.v;
  if (!Number.isFinite(Date.parse(timestamp)) || typeof open !== "number" || !Number.isFinite(open) || open <= 0 ||
      typeof high !== "number" || !Number.isFinite(high) || high <= 0 ||
      typeof low !== "number" || !Number.isFinite(low) || low <= 0 ||
      typeof close !== "number" || !Number.isFinite(close) || close <= 0 ||
      typeof volume !== "number" || !Number.isSafeInteger(volume) || volume <= 0 ||
      low > Math.min(open, close) || high < Math.max(open, close) || low > high) return null;
  return { timestamp: new Date(timestamp).toISOString(), open, high, low, close, volume };
}
async function fetchBarBatch(symbols: string[], auth: { key: string; secret: string }, fetcher: typeof fetch): Promise<Record<string, unknown> | null> {
  const url = new URL("https://data.alpaca.markets/v2/stocks/bars/latest");
  url.searchParams.set("symbols", symbols.join(","));
  url.searchParams.set("feed", "iex");
  url.searchParams.set("currency", "USD");
  const response = await fetcher(url, {
    method: "GET",
    headers: { "APCA-API-KEY-ID": auth.key, "APCA-API-SECRET-KEY": auth.secret, Accept: "application/json" },
    cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(response.status === 401 || response.status === 403 ? "Alpaca IEX feed access is unavailable." : "Alpaca latest-bar request failed.");
  }
  const payload = await readJson(response, MAX_BAR_BYTES);
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  const bars = (payload as Record<string, unknown>).bars;
  return typeof bars === "object" && bars !== null && !Array.isArray(bars) ? bars as Record<string, unknown> : null;
}
export async function getAlpacaLatestMomentumBars(
  symbols: string[],
  sessionStartTimestamp: string,
  deps: Dependencies & { maxAgeSeconds?: number } = {},
): Promise<LatestBarsResult> {
  const unique = [...new Set(symbols.map(symbol => typeof symbol === "string" ? symbol.trim().toUpperCase() : ""))];
  if (!symbols.length || symbols.length > 15_000 || unique.some(symbol => !SYMBOL.test(symbol)) ||
      !Number.isFinite(Date.parse(sessionStartTimestamp))) return emptyBars(symbols.length, 0, "Invalid symbol batch or session start.");
  const env = deps.env ?? process.env;
  const auth = credentials(env);
  if (!auth) return emptyBars(unique.length, Math.ceil(unique.length / BATCH_SIZE), "Alpaca server credentials are not configured.");
  const now = deps.clock?.() ?? new Date();
  const maxAgeSeconds = deps.maxAgeSeconds ?? 120;
  if (!Number.isFinite(now.valueOf()) || !Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 30 || maxAgeSeconds > 600) {
    return emptyBars(unique.length, Math.ceil(unique.length / BATCH_SIZE), "Invalid freshness window.");
  }
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += BATCH_SIZE) batches.push(unique.slice(i, i + BATCH_SIZE));
  const freshBars: Record<string, MomentumBar> = {};
  let staleCount = 0, missingCount = 0, invalidCount = 0;
  try {
    for (let i = 0; i < batches.length; i += CONCURRENCY) {
      const group = batches.slice(i, i + CONCURRENCY);
      const results = await Promise.all(group.map(batch => fetchBarBatch(batch, auth, deps.fetcher ?? fetch)));
      group.forEach((batch, index) => {
        const responseBars = results[index];
        if (!responseBars) { invalidCount += batch.length; return; }
        for (const symbol of batch) {
          if (!Object.hasOwn(responseBars, symbol)) { missingCount++; continue; }
          const bar = parseBar(responseBars[symbol]);
          if (!bar) { invalidCount++; continue; }
          const stamp = Date.parse(bar.timestamp);
          const age = (now.valueOf() - stamp) / 1000;
          if (stamp < Date.parse(sessionStartTimestamp) || age < -30 || age > maxAgeSeconds) {
            staleCount++;
            continue;
          }
          freshBars[symbol] = bar;
        }
      });
    }
    return {
      status: "ok", feed: "IEX", requestedCount: unique.length, freshBars,
      staleCount, missingCount, invalidCount, batches: batches.length, reason: null,
    };
  } catch (error) {
    return emptyBars(unique.length, batches.length, error instanceof Error ? error.message : "Alpaca IEX latest bars unavailable.");
  }
}

const cachedMomentumUniverse = unstable_cache(async () => {
  const result = await loadAlpacaMomentumUniverse();
  if (result.status !== "ok") throw new Error(result.reason ?? "Alpaca universe unavailable");
  return result;
}, ["alpaca-momentum-universe-v2-class-shares"], { revalidate: 21_600 });

export async function getCachedAlpacaMomentumUniverse(): Promise<MomentumUniverseResult> {
  try { return await cachedMomentumUniverse(); }
  catch { return emptyUniverse("Cached Alpaca active-equity universe is unavailable."); }
}
