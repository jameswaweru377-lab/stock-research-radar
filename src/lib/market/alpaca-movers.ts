import { unstable_cache } from "next/cache";
import { marketSessionOpen, marketSessionDate, previousMarketSessionDate } from "../studio/market-session";

export type MarketMover = {
  symbol: string;
  name: string;
  exchange: string;
  price: number;
  change: number;
  percentChange: number;
};
export type MarketMoversResult = {
  status: "ok" | "unavailable";
  source: "Alpaca movers with verified IEX last trades";
  feed: "IEX validated";
  session: "regular" | "last-completed";
  sessionDate: string | null;
  lastUpdated: string | null;
  checkedAt: string;
  gainers: MarketMover[];
  losers: MarketMover[];
  reason: string | null;
};

type Env = Record<string, string | undefined>;
type Asset = { symbol: string; name: string; exchange: string; status: string; tradable: boolean; class: string };
const MAX_ASSET_BYTES = 12 * 1024 * 1024;
const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;
const MAX_TRADE_AGE_MS = 5 * 60_000;
const EXCHANGES = new Set(["NASDAQ", "NYSE", "AMEX", "NYSEAMERICAN", "NYSEARCA", "ARCA", "BATS", "CBOE"]);
const COMMON_SECURITY = /\b(common stock|ordinary shares?|common shares?|american depositary shares?|american depositary receipts?)\b/i;
const NON_COMMON_SECURITY = /\b(warrants?|units?|rights?|preferred(?: stock| shares?)?|depositary shares?|etf|exchange[- ]traded|fund|trust|notes?|bonds?|debentures?|2x|3x|ultra(?:short)?|inverse|leveraged|proshares|direxion|graniteshares|tradr)\b/i;
const source = "Alpaca movers with verified IEX last trades" as const;

function unavailable(now: Date, reason: string, session: "regular" | "last-completed" = marketSessionOpen(now) ? "regular" : "last-completed"): MarketMoversResult {
  return { status: "unavailable", source, feed: "IEX validated", session, sessionDate: marketSessionOpen(now) ? marketSessionDate(now) : previousMarketSessionDate(now), lastUpdated: null, checkedAt: now.toISOString(), gainers: [], losers: [], reason };
}
function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function parseAsset(value: unknown): Asset | null {
  const row = record(value);
  if (!row || typeof row.symbol !== "string" || !/^[A-Z][A-Z0-9.-]{0,14}$/.test(row.symbol) ||
      typeof row.name !== "string" || !row.name.trim() || typeof row.exchange !== "string" ||
      row.status !== "active" || row.tradable !== true || row.class !== "us_equity" ||
      !EXCHANGES.has(row.exchange.toUpperCase()) || !COMMON_SECURITY.test(row.name) || NON_COMMON_SECURITY.test(row.name)) return null;
  return { symbol: row.symbol, name: row.name.trim(), exchange: row.exchange, status: "active", tradable: true, class: "us_equity" };
}
function validPositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}
function expectedSession(now: Date): string | null {
  return marketSessionOpen(now) ? marketSessionDate(now) : previousMarketSessionDate(now);
}

export function normalizeAlpacaMovers(payload: unknown, assetsPayload: unknown, snapshotsPayload: unknown, now = new Date()): MarketMoversResult {
  const body = record(payload);
  const assetRows = Array.isArray(assetsPayload) ? assetsPayload : record(assetsPayload)?.assets;
  const snapshots = record(snapshotsPayload);
  if (!body || body.market_type !== "stocks" || !Array.isArray(body.gainers) || !Array.isArray(body.losers) ||
      typeof body.last_updated !== "string" || !Number.isFinite(Date.parse(body.last_updated)) || !Array.isArray(assetRows) || !snapshots) {
    return unavailable(now, "Alpaca returned an incomplete movers, listing or trade-validation response.");
  }
  const lastUpdatedMs = Date.parse(body.last_updated);
  const ageMs = now.valueOf() - lastUpdatedMs;
  if (ageMs < -120_000) return unavailable(now, "Alpaca returned a future-dated market-movers timestamp.");
  const session = marketSessionOpen(now) ? "regular" : "last-completed";
  const updatedDate = marketSessionDate(new Date(lastUpdatedMs));
  const sessionDate = expectedSession(now);
  if (!sessionDate || updatedDate !== sessionDate) {
    return unavailable(now, "Alpaca has not published a market-movers snapshot for the expected US trading session.");
  }
  if (session === "regular" && ageMs > 180_000) {
    return unavailable(now, "Alpaca's market-movers data is more than three minutes old. Stale rankings were withheld.");
  }

  const assetIndex = new Map<string, Asset>();
  for (const raw of assetRows) {
    const asset = parseAsset(raw);
    if (asset) assetIndex.set(asset.symbol, asset);
  }
  if (!assetIndex.size) return unavailable(now, "The active, tradable US common-stock listing directory is unavailable or empty.");

  const normalizeSide = (rows: unknown[], side: "gainer" | "loser"): MarketMover[] => {
    const seen = new Set<string>();
    const output: MarketMover[] = [];
    for (const raw of rows) {
      const row = record(raw);
      if (!row || typeof row.symbol !== "string" || !/^[A-Z][A-Z0-9.-]{0,14}$/.test(row.symbol) ||
          !validPositive(row.price) || typeof row.change !== "number" || !Number.isFinite(row.change) ||
          typeof row.percent_change !== "number" || !Number.isFinite(row.percent_change)) continue;
      const asset = assetIndex.get(row.symbol);
      const snapshot = record(snapshots[row.symbol]);
      const trade = record(snapshot?.latestTrade);
      if (!asset || !snapshot || !trade || !validPositive(trade.p) || typeof trade.t !== "string" ||
          !Number.isFinite(Date.parse(trade.t)) || seen.has(row.symbol)) continue;
      const tradeTime = new Date(trade.t);
      const tradeAge = now.valueOf() - tradeTime.valueOf();
      if (!marketSessionOpen(tradeTime) || marketSessionDate(tradeTime) !== sessionDate || tradeAge < -30_000 || tradeAge > MAX_TRADE_AGE_MS) continue;

      // The movers endpoint supplies the split-adjusted reference price. Confirm the last trade
      // independently using IEX, then calculate the displayed price and return from that trade.
      const referencePrice = row.price - row.change;
      if (!validPositive(referencePrice)) continue;
      const change = trade.p - referencePrice;
      const percentChange = (change / referencePrice) * 100;
      if (!Number.isFinite(percentChange) || (side === "gainer" && percentChange <= 0) ||
          (side === "loser" && percentChange >= 0)) continue;
      seen.add(row.symbol);
      output.push({ symbol: row.symbol, name: asset.name, exchange: asset.exchange, price: trade.p, change, percentChange });
    }
    return output.sort((a, b) => side === "gainer"
      ? b.percentChange - a.percentChange || a.symbol.localeCompare(b.symbol)
      : a.percentChange - b.percentChange || a.symbol.localeCompare(b.symbol)).slice(0, 10);
  };

  const gainers = normalizeSide(body.gainers, "gainer");
  const losers = normalizeSide(body.losers, "loser");
  if (!gainers.length && !losers.length) return unavailable(now, "No common-stock movers with a fresh trade in the expected US session were verified.", session);
  return {
    status: "ok", source, feed: "IEX validated", session, sessionDate,
    lastUpdated: new Date(lastUpdatedMs).toISOString(), checkedAt: now.toISOString(),
    gainers, losers, reason: null,
  };
}

async function boundedJson(response: Response, maxBytes: number): Promise<unknown> {
  const length = response.headers.get("content-length");
  if (!response.ok || !response.body || (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes))) {
    await response.body?.cancel().catch(() => {});
    throw new Error("Alpaca market-data request failed (HTTP " + response.status + ").");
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
      if (bytes > maxBytes) throw new Error("Alpaca response exceeded the size limit.");
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return JSON.parse(chunks.join("")) as unknown;
  } catch {
    await reader.cancel().catch(() => {});
    throw new Error("Alpaca returned malformed or oversized market data.");
  } finally { reader.releaseLock(); }
}

async function loadActiveAssets(env: Env, fetcher: typeof fetch): Promise<unknown[]> {
  const key = env.ALPACA_API_KEY;
  const secret = env.ALPACA_API_SECRET;
  if (!key || !secret) throw new Error("Alpaca API credentials are not configured on the production server.");
  const url = new URL("https://paper-api.alpaca.markets/v2/assets");
  url.searchParams.set("status", "active");
  url.searchParams.set("asset_class", "us_equity");
  const response = await fetcher(url, { headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000) });
  const payload = await boundedJson(response, MAX_ASSET_BYTES);
  if (!Array.isArray(payload)) throw new Error("Alpaca active-listings response had an invalid shape.");
  return payload;
}
const cachedActiveAssets = unstable_cache(async () => loadActiveAssets(process.env, fetch), ["alpaca-active-us-equity-assets-v2-common-only"], { revalidate: 21_600 });

async function loadSnapshots(symbols: string[], env: Env, fetcher: typeof fetch): Promise<unknown> {
  if (!symbols.length) return {};
  const key = env.ALPACA_API_KEY;
  const secret = env.ALPACA_API_SECRET;
  if (!key || !secret) throw new Error("Alpaca API credentials are not configured on the production server.");
  const url = new URL("https://data.alpaca.markets/v2/stocks/snapshots");
  url.searchParams.set("symbols", symbols.join(","));
  url.searchParams.set("feed", "iex");
  const response = await fetcher(url, { headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8_000) });
  return boundedJson(response, MAX_SNAPSHOT_BYTES);
}

export async function getAlpacaMarketMovers(now = new Date(), env: Env = process.env, fetcher: typeof fetch = fetch): Promise<MarketMoversResult> {
  if (!env.ALPACA_API_KEY || !env.ALPACA_API_SECRET) return unavailable(now, "Alpaca API credentials are missing from the production server. Add ALPACA_API_KEY and ALPACA_API_SECRET to enable live market movers.");
  try {
    const url = new URL("https://data.alpaca.markets/v1beta1/screener/stocks/movers");
    url.searchParams.set("top", "50");
    const response = await fetcher(url, { headers: { "APCA-API-KEY-ID": env.ALPACA_API_KEY, "APCA-API-SECRET-KEY": env.ALPACA_API_SECRET, Accept: "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8_000) });
    const payload = await boundedJson(response, 512 * 1024);
    const body = record(payload);
    if (!body || !Array.isArray(body.gainers) || !Array.isArray(body.losers)) throw new Error("Alpaca returned an invalid movers response.");
    const symbols = [...new Set([...body.gainers, ...body.losers].map(value => record(value)?.symbol).filter((value): value is string => typeof value === "string" && /^[A-Z][A-Z0-9.-]{0,14}$/.test(value)))];
    const assets = process.env.NODE_ENV === "test" ? await loadActiveAssets(env, fetcher) : await cachedActiveAssets();
    const snapshots = await loadSnapshots(symbols, env, fetcher);
    return normalizeAlpacaMovers(payload, assets, snapshots, now);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return unavailable(now, message.includes("credentials") ? message : message.includes("429")
      ? "Alpaca rate limit reached. The last verified ranking was not replaced."
      : message.includes("403") || message.includes("422")
        ? "The configured Alpaca account does not have the required market-data access for live trade validation."
        : "Live Alpaca market-movers data is temporarily unavailable.");
  }
}
