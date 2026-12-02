import { unstable_cache } from "next/cache";
import { marketSessionOpen, marketSessionDate, previousMarketSessionDate } from "../studio/market-session";

export type MarketMover = {
  symbol: string;
  name: string;
  exchange: string;
  price: number;
  change: number;
  percentChange: number;
  volume: number;
  turnover: number;
  splitAdjusted: boolean;
  priceSource: "trade" | "minute-bar";
};
export type MomentumMarketCandidate = {
  symbol: string;
  name: string;
  exchange: string;
  price: number;
  asOf: string;
  dailyPercentChange: number;
  minuteChangePct: number | null;
  minuteVolume: number;
  turnover: number;
  sessionCumulativeVolume: number;
  sessionCumulativeTypicalDollarVolume: number | null;
  spreadBps: number | null;
};
export type MarketMoverCoverage = {
  activeUsEquityAssets: number;
  eligibleCommonStocks: number;
  returnedSnapshots: number;
  freshTrades: number;
  freshMinuteBars: number;
  staleOrInvalid: number;
  missingSnapshots: number;
  excludedAssets: number;
  splitAdjustedStocks: number;
  corporateActionsVerified: boolean;
};
export type MarketMoversResult = {
  status: "ok" | "unavailable";
  source: "IEX snapshots across active US common-stock universe";
  feed: "IEX";
  session: "regular" | "last-completed";
  sessionDate: string | null;
  lastUpdated: string | null;
  checkedAt: string;
  coverage: MarketMoverCoverage;
  gainers: MarketMover[];
  losers: MarketMover[];
  momentumCandidates: MomentumMarketCandidate[];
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
const COMMON_SECURITY = /\b(common stock|ordinary shares?|common shares?|american depositary shares?|american depositary receipts?)\b/i;
const NON_COMMON_SECURITY = /\b(warrants?|units?|rights?|preferred(?: stock| shares?)?|depositary shares?|etf|exchange[- ]traded|fund|trust|notes?|bonds?|debentures?|2x|3x|ultra(?:short)?|inverse|leveraged|proshares|direxion|graniteshares|tradr)\b/i;
const source = "IEX snapshots across active US common-stock universe" as const;

const emptyCoverage = (): MarketMoverCoverage => ({
  activeUsEquityAssets: 0, eligibleCommonStocks: 0, returnedSnapshots: 0,
  freshTrades: 0, freshMinuteBars: 0, staleOrInvalid: 0, missingSnapshots: 0, excludedAssets: 0,
  splitAdjustedStocks: 0, corporateActionsVerified: false,
});
function sessionFor(now: Date): { session: "regular" | "last-completed"; date: string | null } {
  if (marketSessionOpen(now)) return { session: "regular", date: marketSessionDate(now) };
  const today = marketSessionDate(now);
  // After the closing bell, today's session is the last completed session.
  // Before the open, on holidays and on weekends, use the prior exchange session.
  if (today) {
    for (let hours = 1; hours <= 12; hours++) {
      const probe = new Date(now.valueOf() - hours * 60 * 60_000);
      if (marketSessionDate(probe) === today && marketSessionOpen(probe)) return { session: "last-completed", date: today };
    }
  }
  return { session: "last-completed", date: previousMarketSessionDate(now) };
}
function unavailable(now: Date, reason: string, coverage = emptyCoverage()): MarketMoversResult {
  const expected = sessionFor(now);
  return {
    status: "unavailable", source, feed: "IEX", session: expected.session, sessionDate: expected.date,
    lastUpdated: null, checkedAt: now.toISOString(), coverage, gainers: [], losers: [], momentumCandidates: [], reason,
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
  const momentumPool: MomentumMarketCandidate[] = [];
  let lastUpdatedMs = 0;

  for (const [symbol, asset] of assetIndex) {
    const snapshot = record(snapshots[symbol]);
    if (!snapshot) continue;
    const trade = record(snapshot.latestTrade);
    const minute = record(snapshot.minuteBar);
    const daily = record(snapshot.dailyBar);
    const previous = record(snapshot.prevDailyBar);
    if (!daily || !previous || !validPositive(previous.c) || !validPositive(daily.c) ||
        !validVolume(daily.v) || typeof daily.t !== "string" || typeof previous.t !== "string" ||
        !Number.isFinite(Date.parse(daily.t)) || !Number.isFinite(Date.parse(previous.t))) {
      coverage.staleOrInvalid++;
      continue;
    }

    const dailyDate = sessionDateOf(daily.t);
    const previousDate = sessionDateOf(previous.t);
    if (dailyDate !== sessionDate || previousDate !== previousSessionDate) {
      coverage.staleOrInvalid++;
      continue;
    }
    const tradeTime = typeof trade?.t === "string" && Number.isFinite(Date.parse(trade.t)) ? new Date(trade.t) : null;
    const minuteTime = typeof minute?.t === "string" && Number.isFinite(Date.parse(minute.t)) ? new Date(minute.t) : null;
    const tradeAge = tradeTime ? now.valueOf() - tradeTime.valueOf() : Infinity;
    const minuteAge = minuteTime ? now.valueOf() - minuteTime.valueOf() : Infinity;
    const tradeFresh = Boolean(tradeTime && validPositive(trade?.p) && sessionDateOf(trade.t) === sessionDate &&
      marketSessionOpen(tradeTime) && tradeAge >= -30_000 &&
      (expected.session !== "regular" || tradeAge <= MAX_TRADE_AGE_MS));
    const minuteFresh = Boolean(minuteTime && validPositive(minute?.c) && validPositive(minute?.o) &&
      sessionDateOf(minute.t) === sessionDate && marketSessionOpen(minuteTime) &&
      minuteAge >= -30_000 && (expected.session !== "regular" || minuteAge <= MAX_TRADE_AGE_MS));
    if (!tradeFresh && !minuteFresh) {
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
    const priceSource = tradeFresh ? "trade" : "minute-bar";
    const price = tradeFresh ? Number(trade?.p) : Number(minute?.c);
    const asOf = tradeFresh ? tradeTime!.toISOString() : minuteTime!.toISOString();
    const adjustedPreviousClose = previous.c * splitFactor;
    const change = price - adjustedPreviousClose;
    const percentChange = (change / adjustedPreviousClose) * 100;
    const turnover = daily.v * price;
    if (!Number.isFinite(change) || !Number.isFinite(percentChange) || !Number.isFinite(turnover)) {
      coverage.staleOrInvalid++;
      continue;
    }
    if (tradeFresh) coverage.freshTrades++;
    else coverage.freshMinuteBars++;
    lastUpdatedMs = Math.max(lastUpdatedMs, Date.parse(asOf));
    const mover: MarketMover = {
      symbol, name: asset.name, exchange: asset.exchange,
      price, change, percentChange, volume: daily.v, turnover,
      splitAdjusted: splitFactor !== 1, priceSource,
    };
    if (percentChange > 0) gainers.push(mover);
    else if (percentChange < 0) losers.push(mover);

    const minuteChangePct = minuteFresh ? ((Number(minute?.c) / Number(minute?.o)) - 1) * 100 : null;
    const quote = record(snapshot.latestQuote);
    const bid = quote?.bp, ask = quote?.ap;
    const spreadBps = validPositive(bid) && validPositive(ask) && ask >= bid
      ? ((ask - bid) / ((ask + bid) / 2)) * 10_000 : null;
    const sessionVwap = typeof daily.vw === "number" && Number.isFinite(daily.vw) && daily.vw > 0 ? daily.vw : null;
    momentumPool.push({
      symbol, name: asset.name, exchange: asset.exchange, price, asOf,
      dailyPercentChange: percentChange, minuteChangePct,
      minuteVolume: validVolume(minute?.v) ? minute.v : 0,
      turnover, sessionCumulativeVolume: daily.v,
      sessionCumulativeTypicalDollarVolume: sessionVwap === null ? null : sessionVwap * daily.v,
      spreadBps,
    });
  }

  const freshPrices = coverage.freshTrades + coverage.freshMinuteBars;
  if (!freshPrices) {
    return unavailable(now, "No eligible common stocks had a fresh verified IEX trade or minute bar in the expected US session.", coverage);
  }
  gainers.sort((a, b) => b.percentChange - a.percentChange || a.symbol.localeCompare(b.symbol));
  losers.sort((a, b) => a.percentChange - b.percentChange || a.symbol.localeCompare(b.symbol));
  const selected = new Map<string, MomentumMarketCandidate>();
  const addLeaders = (rows:MomentumMarketCandidate[],limit:number) => {
    for (const row of rows.slice(0,limit)) {
      if (selected.size >= 360) break;
      if (!selected.has(row.symbol)) selected.set(row.symbol,row);
    }
  };
  addLeaders([...momentumPool].sort((a,b)=>b.dailyPercentChange-a.dailyPercentChange||a.symbol.localeCompare(b.symbol)),120);
  addLeaders(momentumPool.filter(row=>row.minuteChangePct!==null&&row.minuteChangePct>0)
    .sort((a,b)=>(b.minuteChangePct??0)-(a.minuteChangePct??0)||a.symbol.localeCompare(b.symbol)),120);
  addLeaders([...momentumPool].sort((a,b)=>b.turnover-a.turnover||a.symbol.localeCompare(b.symbol)),80);
  addLeaders([...momentumPool].sort((a,b)=>b.minuteVolume-a.minuteVolume||a.symbol.localeCompare(b.symbol)),80);
  addLeaders(momentumPool.filter(row=>row.minuteChangePct!==null&&row.minuteChangePct<0)
    .sort((a,b)=>(a.minuteChangePct??0)-(b.minuteChangePct??0)||a.symbol.localeCompare(b.symbol)),40);
  return {
    status: "ok", source, feed: "IEX", session: expected.session, sessionDate,
    lastUpdated: new Date(lastUpdatedMs).toISOString(), checkedAt: now.toISOString(), coverage,
    gainers: gainers.slice(0, 20), losers: losers.slice(0, 20),
    momentumCandidates:[...selected.values()], reason: null,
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
  const response = await fetcher(url, {
    headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000),
  });
  const payload = await boundedJson(response, MAX_ASSET_BYTES);
  if (!Array.isArray(payload)) throw new Error("Alpaca active-listings response had an invalid shape.");
  return payload;
}
const cachedActiveAssets = unstable_cache(
  async () => loadActiveAssets(process.env, fetch),
  ["alpaca-active-us-equity-assets-v3-common-only"],
  { revalidate: 21_600 },
);

async function loadSnapshotBatch(symbols: string[], env: Env, fetcher: typeof fetch): Promise<Record<string, unknown>> {
  if (!symbols.length) return {};
  const key = env.ALPACA_API_KEY;
  const secret = env.ALPACA_API_SECRET;
  if (!key || !secret) throw new Error("Alpaca API credentials are not configured on the production server.");
  const url = new URL("https://data.alpaca.markets/v2/stocks/snapshots");
  url.searchParams.set("symbols", symbols.join(","));
  url.searchParams.set("feed", "iex");
  url.searchParams.set("currency", "USD");
  const response = await fetcher(url, {
    headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
  });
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
  const response = await fetcher(url, {
    headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
  });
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
  ["alpaca-iex-full-universe-market-movers-v1"],
  { revalidate: 15 },
);

export async function getAlpacaMarketMovers(now = new Date(), env: Env = process.env, fetcher: typeof fetch = fetch): Promise<MarketMoversResult> {
  if (env === process.env && fetcher === fetch && process.env.NODE_ENV !== "test") return cachedIexMarketMovers();
  return buildIexMarketMovers(now, env, fetcher);
}
