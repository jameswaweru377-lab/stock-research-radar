import type {SessionFacts,MarketContext} from "../facts";
import type { MoverWindow } from "./mover-windows";
import { unstable_cache } from "next/cache";
import { fetchWithoutRedirect } from "../fetch-without-redirect";
import type { MarketListing } from "./listing-browser";
import { marketSessionOpen, marketSessionDate, marketSessionState, marketSessionTradingDate, previousMarketSessionDate } from "../studio/market-session";

export type MarketMover = {
  facts?:SessionFacts;
  symbol: string;
  name: string;
  exchange: string;
  price: number;
  change: number;
  percentChange: number;
  volume: number | null;
  turnover: number | null;
  securityType?: "common-stock" | "other" | "unknown";
  providerRank?: number;
  splitAdjusted: boolean;
  observationKind?: "last-trade" | "indicative-midpoint";
  observationAt?: string;
  windowMoves?: Partial<Record<MoverWindow, number>>;
};
export type MarketMoverCoverage = {
  activeUsEquityAssets: number;
  eligibleCommonStocks: number;
  returnedSnapshots: number;
  freshTrades: number;
  staleOrInvalid: number;
  missingSnapshots: number;
  excludedAssets: number;
  splitAdjustedStocks: number;
  corporateActionsVerified: boolean;
};
export type CommonStockRanking = {
  status:"ready"|"unavailable"; gainers:MarketMover[]; losers:MarketMover[];
  gainerCandidates:number; loserCandidates:number; unknownGainers:number; unknownLosers:number; reason:string|null;
};
export type MarketMoversResult = {
  marketContext?:MarketContext;
  status: "ok" | "unavailable";
  source: "IEX snapshots across active US common-stock universe" | "Alpaca consolidated SIP market-movers screener" | "Alpaca extended-hours snapshots of ranked candidates" | "Precomputed delayed SIP after-hours listings" | "Saved pre-market listings, 15 min delay" | "Saved overnight listings, 15 min delay" | "Saved session listings";
  scope?: "extended-candidates" | "after-hours-snapshot";
  windowAsOf?: string;
  windowFeed?: "iex" | "delayed_sip" | "boats";
  feed: "IEX" | "SIP";
  session: "pre-market" | "regular" | "after-hours" | "overnight" | "last-completed";
  sessionDate: string | null;
  lastUpdated: string | null;
  checkedAt: string;
  coverage: MarketMoverCoverage;
  commonStocks?: CommonStockRanking;
  gainers: MarketMover[];
  losers: MarketMover[];
  reason: string | null;
};

type Env = Record<string, string | undefined>;
type Asset = { symbol: string; name: string; exchange: string; status: string; tradable: boolean; class: string };
const MAX_ASSET_BYTES = 12 * 1024 * 1024;
const MAX_SNAPSHOT_BYTES = 4 * 1024 * 1024;
const MAX_TRADE_AGE_MS = 3 * 60_000;
const SNAPSHOT_BATCH_SIZE = 300;
const SNAPSHOT_CONCURRENCY = 4;
const EXCHANGES = new Set(["NASDAQ", "NYSE", "AMEX", "NYSEAMERICAN", "NYSEARCA", "ARCA", "BATS", "CBOE"]);
const COMMON_SECURITY = /\b(common stock|ordinary shares?|common shares?|american depositary shares?|american depositary receipts?)\b|\bclass\s+[a-z]\s+(?:common\s+)?(?:stock|shares?|ordinary shares?)\s*$/i;
export const NON_COMMON_SECURITY = /\b(warrants?|units?|rights?|preferred(?: stock| shares?)?|etf|etn|exchange[- ]traded|fund|trust|notes?|bonds?|debentures?|2x|3x|ultra(?:short)?|inverse|leveraged|proshares|direxion|graniteshares|tradr)\b/i;
const source = "IEX snapshots across active US common-stock universe" as const;

const emptyCoverage = (): MarketMoverCoverage => ({
  activeUsEquityAssets: 0, eligibleCommonStocks: 0, returnedSnapshots: 0,
  freshTrades: 0, staleOrInvalid: 0, missingSnapshots: 0, excludedAssets: 0,
  splitAdjustedStocks: 0, corporateActionsVerified: false,
});
type ExpectedSession={session:"pre-market"|"regular"|"after-hours"|"overnight"|"last-completed";date:string|null;fallbackDate:string|null};
function lastCompletedSessionDate(now:Date):string|null{
 const today=marketSessionDate(now);
 if(today)for(let hours=1;hours<=12;hours++){
  const probe=new Date(now.valueOf()-hours*60*60_000);
  if(marketSessionDate(probe)===today&&marketSessionOpen(probe))return today;
 }
 return previousMarketSessionDate(now);
}
function sessionFor(now:Date):ExpectedSession{
 if(marketSessionOpen(now))return {session:"regular",date:marketSessionDate(now),fallbackDate:null};
 return {session:"last-completed",date:lastCompletedSessionDate(now),fallbackDate:null};
}
function unavailable(now: Date, reason: string, coverage = emptyCoverage()): MarketMoversResult {
  const expected = sessionFor(now);
  return {
    status: "unavailable", source, feed: "IEX", session: expected.session, sessionDate: expected.date,
    lastUpdated: null, checkedAt: now.toISOString(), coverage, gainers: [], losers: [], reason,
  };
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
function validVolume(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
function sessionDateOf(value: unknown): string | null {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return null;
  return marketSessionDate(new Date(value));
}

export function normalizeIexMarketMovers(assetsPayload: unknown, snapshotsPayload: unknown, now = new Date(), splitAdjustments: Record<string, number> = {}, invalidSplitSymbols: string[] = []): MarketMoversResult {
  const assetRows = Array.isArray(assetsPayload) ? assetsPayload : record(assetsPayload)?.assets;
  const snapshots = record(snapshotsPayload);
  const expected = sessionFor(now);
  const sessionDate = expected.date;
  const previousSessionDate = sessionDate ? previousMarketSessionDate(new Date(sessionDate + "T17:00:00.000Z")) : null;
  if (!Array.isArray(assetRows) || !snapshots || !sessionDate || !previousSessionDate) {
    return unavailable(now, "Alpaca returned an incomplete active-listing or IEX snapshot response.");
  }

  const assetIndex = new Map<string, Asset>();
  let activeUsEquityAssets = 0;
  for (const raw of assetRows) {
    const row = record(raw);
    if (row?.status === "active" && row.class === "us_equity") activeUsEquityAssets++;
    const asset = parseAsset(raw);
    if (asset && !assetIndex.has(asset.symbol)) assetIndex.set(asset.symbol, asset);
  }
  const eligibleCommonStocks = assetIndex.size;
  if (!eligibleCommonStocks) return unavailable(now, "The active, tradable US common-stock listing directory is unavailable or empty.");

  const returnedSymbols = Object.keys(snapshots).filter(symbol => assetIndex.has(symbol));
  const coverage: MarketMoverCoverage = {
    activeUsEquityAssets, eligibleCommonStocks, returnedSnapshots: returnedSymbols.length,
    freshTrades: 0, staleOrInvalid: 0,
    missingSnapshots: Math.max(0, eligibleCommonStocks - returnedSymbols.length),
    excludedAssets: Math.max(0, activeUsEquityAssets - eligibleCommonStocks),
    splitAdjustedStocks: Object.keys(splitAdjustments).length, corporateActionsVerified: true,
  };
  const invalidSplits = new Set(invalidSplitSymbols);
  const gainers: MarketMover[] = [];
  const losers: MarketMover[] = [];
  let lastUpdatedMs = 0;

  for (const [symbol, asset] of assetIndex) {
    const snapshot = record(snapshots[symbol]);
    if (!snapshot) continue;
    const trade = record(snapshot.latestTrade);
    const daily = record(snapshot.dailyBar);
    const previous = record(snapshot.prevDailyBar);
    if (!trade || !daily || !previous || !validPositive(trade.p) || !validPositive(previous.c) ||
        !validPositive(daily.c) || !validVolume(daily.v) || typeof trade.t !== "string" ||
        typeof daily.t !== "string" || typeof previous.t !== "string" ||
        !Number.isFinite(Date.parse(trade.t)) || !Number.isFinite(Date.parse(daily.t)) ||
        !Number.isFinite(Date.parse(previous.t))) {
      coverage.staleOrInvalid++;
      continue;
    }

    const tradeTime = new Date(trade.t);
    const tradeDate = sessionDateOf(trade.t);
    const dailyDate = sessionDateOf(daily.t);
    const previousDate = sessionDateOf(previous.t);
    const ageMs = now.valueOf() - tradeTime.valueOf();
    if (tradeDate !== sessionDate || dailyDate !== sessionDate || previousDate !== previousSessionDate ||
        !marketSessionOpen(tradeTime) || ageMs < -30_000 || (expected.session === "regular" && ageMs > MAX_TRADE_AGE_MS)) {
      coverage.staleOrInvalid++;
      continue;
    }

    if (invalidSplits.has(symbol)) {
      coverage.staleOrInvalid++;
      continue;
    }
    const splitFactor = splitAdjustments[symbol] ?? 1;
    if (!validPositive(splitFactor)) {
      coverage.staleOrInvalid++;
      continue;
    }
    const adjustedPreviousClose = previous.c * splitFactor;
    const change = trade.p - adjustedPreviousClose;
    const percentChange = (change / adjustedPreviousClose) * 100;
    const turnover = daily.v * trade.p;
    if (!Number.isFinite(change) || !Number.isFinite(percentChange) || !Number.isFinite(turnover)) {
      coverage.staleOrInvalid++;
      continue;
    }
    coverage.freshTrades++;
    lastUpdatedMs = Math.max(lastUpdatedMs, tradeTime.valueOf());
    const mover: MarketMover = {
      symbol, name: asset.name, exchange: asset.exchange,
      price: trade.p, change, percentChange, volume: daily.v, turnover, splitAdjusted: splitFactor !== 1,
    };
    if (percentChange > 0) gainers.push(mover);
    else if (percentChange < 0) losers.push(mover);
  }

  if (!coverage.freshTrades) {
    return unavailable(now, "No eligible common stocks had a verified IEX trade in the expected US session.", coverage);
  }
  gainers.sort((a, b) => b.percentChange - a.percentChange || a.symbol.localeCompare(b.symbol));
  losers.sort((a, b) => a.percentChange - b.percentChange || a.symbol.localeCompare(b.symbol));
  return {
    status: "ok", source, feed: "IEX", session: expected.session, sessionDate,
    lastUpdated: new Date(lastUpdatedMs).toISOString(), checkedAt: now.toISOString(), coverage,
    gainers: gainers.slice(0, 10), losers: losers.slice(0, 10), reason: null,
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
  const response = await fetchWithoutRedirect(url, {
    headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" },
    cache: "no-store", signal: AbortSignal.timeout(12_000),
  }, fetcher);
  const payload = await boundedJson(response, MAX_ASSET_BYTES);
  if (!Array.isArray(payload)) throw new Error("Alpaca active-listings response had an invalid shape.");
  // Cache only the six fields used by ranking and classification. Alpaca
  // includes additional metadata that is never read by this application.
  return payload.flatMap(raw => {
    const row = record(raw);
    if (!row || typeof row.symbol !== "string") return [];
    return [{
      symbol: row.symbol,
      name: row.name,
      exchange: row.exchange,
      status: row.status,
      tradable: row.tradable,
      class: row.class,
    }];
  });
}
const cachedActiveAssets = unstable_cache(
  async () => loadActiveAssets(process.env, fetch),
  ["alpaca-active-us-equity-assets-v3-common-only"],
  { revalidate: 21_600 },
);

/** The listing directory is independent of quote availability and market hours. */
export async function getActiveUsListings() {
  const assets = await cachedActiveAssets();
  const listings = new Map<string, MarketListing>();
  for (const raw of assets) {
    const row = record(raw);
    if (!row || row.status !== "active" || row.class !== "us_equity" ||
        typeof row.symbol !== "string" || !/^[A-Z0-9][A-Z0-9./^-]{0,19}$/.test(row.symbol) ||
        typeof row.name !== "string" || !row.name.trim() || typeof row.exchange !== "string" ||
        !EXCHANGES.has(row.exchange.toUpperCase())) continue;
    listings.set(row.symbol, { symbol: row.symbol, name: row.name.trim(), exchange: row.exchange });
  }
  if (!listings.size) throw new Error("Alpaca's US exchange-listed directory is empty.");
  return [...listings.values()].sort((a, b) => a.symbol.localeCompare(b.symbol, "en-US"));
}

async function loadSnapshotBatch(symbols: string[], env: Env, fetcher: typeof fetch): Promise<Record<string, unknown>> {
  if (!symbols.length) return {};
  const key = env.ALPACA_API_KEY;
  const secret = env.ALPACA_API_SECRET;
  if (!key || !secret) throw new Error("Alpaca API credentials are not configured on the production server.");
  const url = new URL("https://data.alpaca.markets/v2/stocks/snapshots");
  url.searchParams.set("symbols", symbols.join(","));
  url.searchParams.set("feed", "iex");
  url.searchParams.set("currency", "USD");
  const response = await fetchWithoutRedirect(url, {
    headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" },
    cache: "no-store", signal: AbortSignal.timeout(10_000),
  }, fetcher);
  const payload = record(await boundedJson(response, MAX_SNAPSHOT_BYTES));
  if (!payload) throw new Error("Alpaca returned an invalid IEX snapshot response.");
  return payload;
}

async function loadAllSnapshots(symbols: string[], env: Env, fetcher: typeof fetch): Promise<Record<string, unknown>> {
  const batches: string[][] = [];
  for (let index = 0; index < symbols.length; index += SNAPSHOT_BATCH_SIZE) {
    batches.push(symbols.slice(index, index + SNAPSHOT_BATCH_SIZE));
  }
  const combined: Record<string, unknown> = {};
  for (let index = 0; index < batches.length; index += SNAPSHOT_CONCURRENCY) {
    const group = batches.slice(index, index + SNAPSHOT_CONCURRENCY);
    const results = await Promise.all(group.map(batch => loadSnapshotBatch(batch, env, fetcher)));
    for (const result of results) Object.assign(combined, result);
  }
  if (Object.keys(combined).length === 0) throw new Error("Alpaca returned no IEX snapshots for the eligible US-stock universe.");
  return combined;
}


type SplitAdjustmentResult = { factors: Record<string, number>; invalidSymbols: string[]; actionSymbols: string[] };
function dateDaysBefore(value: string, days: number): string {
  const date = new Date(value + "T00:00:00.000Z");
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}
async function loadSplitAdjustmentBatch(symbols: string[], sessionDate: string, env: Env, fetcher: typeof fetch): Promise<SplitAdjustmentResult> {
  if (!symbols.length) return { factors: {}, invalidSymbols: [], actionSymbols: [] };
  const key = env.ALPACA_API_KEY;
  const secret = env.ALPACA_API_SECRET;
  if (!key || !secret) throw new Error("Alpaca corporate-action credentials are not configured.");
  const url = new URL("https://data.alpaca.markets/v1/corporate-actions");
  url.searchParams.set("symbols", symbols.join(","));
  url.searchParams.set("types", "forward_split,reverse_split");
  url.searchParams.set("region", "us");
  url.searchParams.set("start", dateDaysBefore(sessionDate, 30));
  url.searchParams.set("end", sessionDate);
  url.searchParams.set("limit", "1000");
  url.searchParams.set("sort", "asc");
  const response = await fetchWithoutRedirect(url, {
    headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" },
    cache: "no-store", signal: AbortSignal.timeout(10_000),
  }, fetcher);
  const payload = record(await boundedJson(response, 1_048_576));
  const actions = record(payload?.corporate_actions);
  if (!payload || !actions || !Object.hasOwn(payload, "next_page_token") || payload.next_page_token !== null) {
    throw new Error("Alpaca corporate-action response was incomplete or paginated.");
  }
  const factors: Record<string, number> = {};
  const invalidSymbols = new Set<string>();
  const actionSymbols = new Set<string>();
  for (const kind of ["forward_splits", "reverse_splits"] as const) {
    const rows = actions[kind];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) throw new Error("Alpaca corporate-action split response had an invalid shape.");
    for (const raw of rows) {
      const row = record(raw);
      const symbol = typeof row?.symbol === "string" ? row.symbol.toUpperCase() : "";
      if (!symbol || !symbols.includes(symbol) || row?.ex_date !== sessionDate) continue;
      const newRate = row.new_rate;
      const oldRate = row.old_rate;
      if (!validPositive(newRate) || !validPositive(oldRate) ||
          (kind === "reverse_splits" && newRate >= oldRate) ||
          (kind === "forward_splits" && newRate <= oldRate)) {
        invalidSymbols.add(symbol);
        continue;
      }
      const factor = oldRate / newRate;
      if (!validPositive(factor)) {
        invalidSymbols.add(symbol);
        continue;
      }
      factors[symbol] = (factors[symbol] ?? 1) * factor;
      actionSymbols.add(symbol);
    }
  }
  return { factors, invalidSymbols: [...invalidSymbols], actionSymbols: [...actionSymbols] };
}
async function loadSessionSplitAdjustments(symbols: string[], sessionDate: string, env: Env, fetcher: typeof fetch): Promise<SplitAdjustmentResult> {
  const batches: string[][] = [];
  for (let index = 0; index < symbols.length; index += SNAPSHOT_BATCH_SIZE) batches.push(symbols.slice(index, index + SNAPSHOT_BATCH_SIZE));
  const combined: SplitAdjustmentResult = { factors: {}, invalidSymbols: [], actionSymbols: [] };
  for (let index = 0; index < batches.length; index += SNAPSHOT_CONCURRENCY) {
    const group = batches.slice(index, index + SNAPSHOT_CONCURRENCY);
    const results = await Promise.all(group.map(batch => loadSplitAdjustmentBatch(batch, sessionDate, env, fetcher)));
    for (const result of results) {
      Object.assign(combined.factors, result.factors);
      combined.invalidSymbols.push(...result.invalidSymbols);
      combined.actionSymbols.push(...result.actionSymbols);
    }
  }
  combined.invalidSymbols = [...new Set(combined.invalidSymbols)];
  combined.actionSymbols = [...new Set(combined.actionSymbols)];
  return combined;
}
const cachedSessionSplitAdjustments = unstable_cache(
  async (sessionDate: string) => {
    const assets = await cachedActiveAssets();
    const rows = Array.isArray(assets) ? assets : [];
    const symbols = [...new Set(rows.map(raw => parseAsset(raw)?.symbol).filter((symbol): symbol is string => Boolean(symbol)))].sort();
    return loadSessionSplitAdjustments(symbols, sessionDate, process.env, fetch);
  },
  ["alpaca-session-split-adjustments-v1"],
  { revalidate: 21_600 },
);

async function buildIexMarketMovers(now: Date, env: Env, fetcher: typeof fetch): Promise<MarketMoversResult> {
  if (!env.ALPACA_API_KEY || !env.ALPACA_API_SECRET) {
    return unavailable(now, "Alpaca API credentials are missing from the production server. Add ALPACA_API_KEY and ALPACA_API_SECRET to enable live market movers.");
  }
  try {
    const assets = env === process.env && fetcher === fetch ? await cachedActiveAssets() : await loadActiveAssets(env, fetcher);
    const rows = Array.isArray(assets) ? assets : [];
    const symbols = [...new Set(rows.map(raw => parseAsset(raw)?.symbol).filter((symbol): symbol is string => Boolean(symbol)))].sort();
    if (!symbols.length) return unavailable(now, "No eligible active common stocks were found in the Alpaca asset directory.");
    const sessionDate = sessionFor(now).date;
    if (!sessionDate) return unavailable(now, "The expected US trading session could not be determined.");
    const [snapshots, splitActions] = await Promise.all([
      loadAllSnapshots(symbols, env, fetcher),
      env === process.env && fetcher === fetch
        ? cachedSessionSplitAdjustments(sessionDate)
        : loadSessionSplitAdjustments(symbols, sessionDate, env, fetcher),
    ]);
    return normalizeIexMarketMovers(rows, snapshots, now, splitActions.factors, splitActions.invalidSymbols);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return unavailable(now, message.includes("credentials") ? message : message.includes("429")
      ? "Alpaca rate limit reached. The full IEX universe scan was withheld."
      : message.includes("403") || message.includes("422")
        ? "The configured Alpaca account does not have the required IEX snapshot access."
        : message.includes("corporate-action") || message.includes("split")
          ? "Corporate-action split data could not be verified. The ranking was withheld to avoid false split-driven moves."
          : "The full IEX market-movers scan is temporarily unavailable. Partial rankings were withheld.");
  }
}

const cachedIexMarketMovers = unstable_cache(
  async () => buildIexMarketMovers(new Date(), process.env, fetch),
  ["alpaca-iex-full-universe-market-movers-v2-class-shares"],
  { revalidate: 15 },
);

export async function getIexMarketMovers(now = new Date(), env: Env = process.env, fetcher: typeof fetch = fetch): Promise<MarketMoversResult> {
  if (env === process.env && fetcher === fetch && process.env.NODE_ENV !== "test") return cachedIexMarketMovers();
  return buildIexMarketMovers(now, env, fetcher);
}

const sipSource = "Alpaca consolidated SIP market-movers screener" as const;
export const MAX_SIP_RANK_AGE_MS = 180_000;
function sipSessionFor(now:Date):ExpectedSession{
 const state=marketSessionState(now),today=marketSessionDate(now),last=lastCompletedSessionDate(now);
 if(state==="regular")return {session:"regular",date:today,fallbackDate:null};
 if(state==="pre-market")return {session:"pre-market",date:today,fallbackDate:last};
 if(state==="after-hours")return {session:"after-hours",date:today,fallbackDate:today};
 if(state==="overnight")return {session:"overnight",date:marketSessionTradingDate(now),fallbackDate:last};
 return {session:"last-completed",date:last,fallbackDate:null};
}
function unavailableSip(now: Date, reason: string): MarketMoversResult {
  const expected=sipSessionFor(now);
  return { ...unavailable(now, reason), source: sipSource, feed: "SIP", session:expected.session, sessionDate:expected.date };
}

/** Preserve the actual provider ranking. Do not rerank with single-venue quotes,
 * invent volume, or silently drop securities for missing metadata. */
export const MAX_SIP_EXTENDED_RANK_AGE_MS = 20 * 60_000;
const MAX_SIP_LAST_RANK_AGE_MS = 7 * 24 * 60 * 60_000;
export function normalizeSipMarketMovers(payload: unknown, now = new Date(), maxResults=50): MarketMoversResult {
  const data = record(payload);
  if(!data)return unavailableSip(now,"The consolidated screener returned an invalid response.");
  const expected = sipSessionFor(now);
  const stamp = typeof data?.last_updated === "string" ? Date.parse(data.last_updated) : NaN;
  const age = now.valueOf() - stamp;
  const observed=Number.isFinite(stamp)?marketSessionState(new Date(stamp)):"closed";
  const observedDate=Number.isFinite(stamp)?marketSessionTradingDate(new Date(stamp)):null;
  let resultSession:ExpectedSession["session"]=expected.session,resultDate=expected.date,valid=false;
  if(data.market_type==="stocks"&&expected.date&&Number.isFinite(stamp)&&age>=-5000){
    if(expected.session==="regular"){
      valid=observed==="regular"&&observedDate===expected.date&&age<=MAX_SIP_RANK_AGE_MS;
    }else if(expected.session==="pre-market"||expected.session==="after-hours"||expected.session==="overnight"){
      if(observed===expected.session&&observedDate===expected.date&&age<=MAX_SIP_EXTENDED_RANK_AGE_MS)valid=true;
      else if(expected.fallbackDate&&observedDate===expected.fallbackDate&&
        (observed==="regular"||observed==="after-hours")&&age<=MAX_SIP_LAST_RANK_AGE_MS){
        valid=true;resultSession="last-completed";resultDate=expected.fallbackDate;
      }
    }else{
      valid=observedDate===expected.date&&age<=MAX_SIP_LAST_RANK_AGE_MS;
      resultSession="last-completed";
    }
  }
  if(!valid)return unavailableSip(now,"No fresh consolidated or last-available SIP ranking for the expected US session.");
  const seen = new Set<string>();
  function parseSide(values: unknown, direction: 1 | -1): MarketMover[] | null {
    if (!Array.isArray(values) || values.length > maxResults || maxResults>50) return null;
    const rows: MarketMover[] = [];
    let previous = Infinity;
    for (const raw of values) {
      const r = record(raw);
      if (!r || typeof r.symbol !== "string" || !/^[A-Z][A-Z0-9.-]{0,14}$/.test(r.symbol) ||
          seen.has(r.symbol) || !validPositive(r.price) || typeof r.change !== "number" ||
          !Number.isFinite(r.change) || direction * r.change <= 0 || typeof r.percent_change !== "number" ||
          !Number.isFinite(r.percent_change) || direction * r.percent_change <= 0 ||
          direction * r.percent_change > previous || r.price - r.change <= 0) return null;
      seen.add(r.symbol);
      previous = direction * r.percent_change;
      rows.push({ symbol: r.symbol, name: r.symbol, exchange: "", price: r.price,
        change: r.change, percentChange: r.percent_change, volume: null, turnover: null,
        splitAdjusted: false, securityType: "unknown", providerRank:rows.length+1 });
    }
    return rows;
  }
  const gainers = parseSide(data.gainers, 1), losers = parseSide(data.losers, -1);
  if (!gainers || !losers) return unavailableSip(now, "The consolidated screener returned invalid or incomplete ranking data.");
  return { status: "ok", source: sipSource, feed: "SIP", session: resultSession,
    sessionDate: resultDate, lastUpdated: new Date(stamp).toISOString(), checkedAt: now.toISOString(),
    coverage: emptyCoverage(), gainers, losers, reason: null };
}

// A missing enrichment must never hide the provider's ranking. Separate safety
// checks prevent raw-candle paper signals for unclassified/split instruments.
function deadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([promise, new Promise<T>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Optional mover enrichment timed out.")), ms);
  })]).finally(() => clearTimeout(timer));
}
const cachedRankSplits = unstable_cache(
  async (symbols: string[], date: string) => loadSessionSplitAdjustments(symbols, date, process.env, fetch),
  ["alpaca-sip-ranked-split-check-v1"], { revalidate: 21_600 },
);
async function buildSipMarketMovers(now: Date, env: Env, fetcher: typeof fetch): Promise<MarketMoversResult> {
  const key = env.ALPACA_API_KEY, secret = env.ALPACA_API_SECRET;
  if (!key || !secret) return unavailableSip(now, "Alpaca market-data credentials are not configured.");
  const production = env === process.env && fetcher === fetch;
  try {
    const url = new URL("https://data.alpaca.markets/v1beta1/screener/stocks/movers");
    url.searchParams.set("top", "50");
    const response = await fetchWithoutRedirect(url, {
      headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" },
      cache: "no-store", signal: AbortSignal.timeout(4000),
    }, fetcher);
    const payload = await boundedJson(response, 128_000);
    const result = normalizeSipMarketMovers(payload, production ? new Date() : now, 50);
    if (result.status !== "ok" || !result.sessionDate) return result;
    const rows = [...result.gainers, ...result.losers];
    if (!rows.length) return {...result,commonStocks:{status:"ready",gainers:[],losers:[],gainerCandidates:0,loserCandidates:0,unknownGainers:0,unknownLosers:0,reason:null}};
    const symbols = rows.map(r => r.symbol).sort();
    const [assets, splits] = await Promise.allSettled([
      deadline(production ? cachedActiveAssets() : loadActiveAssets(env, fetcher), 3500),
      deadline(production ? cachedRankSplits(symbols, result.sessionDate) : loadSessionSplitAdjustments(symbols, result.sessionDate, env, fetcher), 3500),
    ]);
    if (assets.status === "fulfilled") {
      // Only the provider's top 50 gainers and losers need enrichment. Avoid
      // duplicating the full active-listing directory into a second Map.
      const rankedSymbols = new Set(symbols);
      const index = new Map<string, unknown>();
      for (const raw of assets.value) {
        const asset = record(raw);
        if (typeof asset?.symbol === "string" && rankedSymbols.has(asset.symbol)) index.set(asset.symbol, raw);
      }
      for (const row of rows) {
        const raw = index.get(row.symbol), asset = record(raw);
        if (asset && typeof asset.name === "string" && asset.name.trim()) {
          row.name = asset.name.trim();
          row.exchange = typeof asset.exchange === "string" ? asset.exchange : "";
          row.securityType = parseAsset(raw) ? "common-stock" : NON_COMMON_SECURITY.test(asset.name) ? "other" : "unknown";
        }
      }
    }
    if (splits.status === "fulfilled") {
      const flagged = new Set([...splits.value.actionSymbols, ...splits.value.invalidSymbols]);
      for (const row of rows) row.splitAdjusted = flagged.has(row.symbol);
      result.coverage.corporateActionsVerified = true;
      result.coverage.splitAdjustedStocks = rows.filter(row => row.splitAdjusted).length;
    }
    const commonStocks:CommonStockRanking={
      status:assets.status==="fulfilled"?"ready":"unavailable",
      gainers:result.gainers.filter(row=>row.securityType==="common-stock").slice(0,50),
      losers:result.losers.filter(row=>row.securityType==="common-stock").slice(0,50),
      gainerCandidates:result.gainers.length,loserCandidates:result.losers.length,
      unknownGainers:result.gainers.filter(row=>row.securityType==="unknown").length,
      unknownLosers:result.losers.filter(row=>row.securityType==="unknown").length,
      reason:assets.status==="fulfilled"?null:"The listing directory is unavailable; common stocks cannot be verified."
    };
    return {...result,commonStocks,gainers:result.gainers.slice(0,50),losers:result.losers.slice(0,50)};
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return unavailableSip(now, message.includes("403") || message.includes("422")
      ? "The configured account cannot access the consolidated SIP screener. No IEX-only ranking is presented as the US top movers."
      : message.includes("429") ? "Alpaca screener rate limit reached. Waiting for the next refresh."
      : "The consolidated SIP market-movers screener is temporarily unavailable.");
  }
}
const cachedSipMarketMovers = unstable_cache(
  () => buildSipMarketMovers(new Date(), process.env, fetch),
  ["alpaca-consolidated-sip-movers-v3-class-shares"], { revalidate: 15 },
);
export async function getAlpacaMarketMovers(now = new Date(), env: Env = process.env, fetcher: typeof fetch = fetch): Promise<MarketMoversResult> {
  if (env !== process.env || fetcher !== fetch || process.env.NODE_ENV === "test") return buildSipMarketMovers(now, env, fetcher);
  const result = await cachedSipMarketMovers();
  const current = new Date(), expected = sipSessionFor(current);
  const age = current.valueOf() - Date.parse(result.lastUpdated ?? "");
  const currentMatch=result.session===expected.session&&result.sessionDate===expected.date;
  const fallbackMatch=Boolean(expected.fallbackDate&&result.session==="last-completed"&&result.sessionDate===expected.fallbackDate);
  const maxAge=result.session==="regular"?MAX_SIP_RANK_AGE_MS:
    result.session==="pre-market"||result.session==="after-hours"||result.session==="overnight"?MAX_SIP_EXTENDED_RANK_AGE_MS:MAX_SIP_LAST_RANK_AGE_MS;
  if (result.status === "ok" && ((!currentMatch&&!fallbackMatch) ||
      !Number.isFinite(age) || age < -5000 || age > maxAge)) {
    return unavailableSip(current, "Waiting for the consolidated screener to publish a current or last-available session ranking.");
  }
  return result;
}
