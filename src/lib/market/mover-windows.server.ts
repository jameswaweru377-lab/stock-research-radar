import { unstable_cache } from "next/cache";
import { fetchWithoutRedirect } from "../fetch-without-redirect";
import { marketSessionState, marketSessionTradingDate } from "../studio/market-session";
import { parseBars } from "./chart-intervals";
import { parseMarketSymbols } from "./alpaca";
import { moverWindows, type MoverWindow } from "./mover-windows";
import type { MarketMoversResult } from "./alpaca-movers";

const windowRefreshMs = 300_000;
const oneMinute = 60_000;

/** Newest one-minute close at or before each lookback time, in the same session.
 * IEX and overnight feeds have no bar for minutes without a trade, so exact-minute
 * matching left most small-cap rows blank; a minute with no trade keeps the last
 * traded price (as on any chart). The latest close must be at most 10 minutes old. */
export const maxLatestAgeMinutes = 10;
export function calculateMoverWindows(raw: unknown, end: number) {
  const latestStart = end - oneMinute;
  const latestDate = new Date(latestStart);
  const phase = marketSessionState(latestDate);
  const date = marketSessionTradingDate(latestDate);
  const moves: Partial<Record<MoverWindow, number>> = {};
  if (phase === "closed" || !date) return moves;
  const bars = parseBars(raw).map(bar => ({ t: Date.parse(bar.timestamp), close: bar.close }))
    .filter(bar => Number.isFinite(bar.t) && bar.close > 0 && bar.t <= latestStart)
    .filter(bar => { const time = new Date(bar.t); return marketSessionState(time) === phase && marketSessionTradingDate(time) === date; })
    .sort((a, b) => a.t - b.t);
  const at = (time: number) => { let found: (typeof bars)[number] | undefined; for (const bar of bars) { if (bar.t > time) break; found = bar; } return found; };
  const current = at(latestStart);
  if (!current || latestStart - current.t > maxLatestAgeMinutes * oneMinute) return moves;
  for (const [minutes] of moverWindows) {
    const prior = at(latestStart - minutes * oneMinute);
    if (prior) moves[minutes] = (current.close / prior.close - 1) * 100;
  }
  return moves;
}

/** End of the regular session on a trading date (first minute after the close), or null. */
export function regularSessionEnd(date: string) {
  const base = Date.parse(date + "T12:00:00Z");
  if (!Number.isFinite(base)) return null;
  let last: number | null = null;
  for (let t = base; t < base + 14 * 3_600_000; t += oneMinute) {
    const time = new Date(t);
    if (marketSessionState(time) === "regular" && marketSessionTradingDate(time) === date) last = t;
    else if (last !== null) break;
  }
  return last === null ? null : last + oneMinute;
}

type WindowFeed = "iex" | "delayed_sip" | "boats";

export function moverWindowCacheKey(end: number, feed: WindowFeed) {
  return ["mover-window-bars-1m-v2", String(end), feed] as const;
}

async function fetchWindows(symbols: string[], end: number, feed: WindowFeed, extraKey: string) {
  // Do not key this cache by the changing top-mover list. The first ranked
  // batch in a five-minute slot is reused for that slot, avoiding a new
  // provider request whenever the 10-second Movers ranking changes.
  const cached = unstable_cache(async () => {
    const key = process.env.ALPACA_API_KEY, secret = process.env.ALPACA_API_SECRET;
    if (!key || !secret) return {};
    const batches = [];
    // 60 symbols × 151 one-minute bars = 9,060 points, below Alpaca's 10,000-point page limit.
    for (let i=0; i<symbols.length; i+=60) {
      const batch = symbols.slice(i,i+60);
      batches.push((async () => {
        // 151 minutes: the 120-minute lookback plus 30 minutes so a quiet stock still has its
        // last trade before the oldest lookback point.
        const start = new Date(end-151*oneMinute).toISOString();
        const endTime = new Date(end-1).toISOString();
        const bars: Record<string, unknown[]> = {};
        let pageToken: string | null = null;
        for (let page = 0; page < 3; page++) {
          const params = new URLSearchParams({ symbols: batch.join(","), timeframe: "1Min", feed, limit: "10000",
            start, end: endTime, adjustment: "split", sort: "asc" });
          if (pageToken) params.set("page_token", pageToken);
          const url = new URL("https://data.alpaca.markets/v2/stocks/bars");
          url.search = params.toString();
          const res = await fetchWithoutRedirect(url, { cache: "no-store", signal: AbortSignal.timeout(4500),
            headers: {"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"} });
          if (!res.ok) { await res.body?.cancel(); return []; }
          const data = await res.json() as { bars?: Record<string, unknown[]>; next_page_token?: string | null };
          for (const [symbol, values] of Object.entries(data.bars ?? {})) {
            if (Array.isArray(values)) bars[symbol] = [...(bars[symbol] ?? []), ...values];
          }
          pageToken = data.next_page_token ?? null;
          if (!pageToken) break;
        }
        if (pageToken) return [];
        return batch.map(symbol => [symbol,calculateMoverWindows(bars[symbol],end)] as const);
      })());
    }
    return Object.fromEntries((await Promise.allSettled(batches)).flatMap(result => result.status==="fulfilled" ? result.value : []));
  }, [...moverWindowCacheKey(end,feed), extraKey], { revalidate: 300 });
  return cached();
}

// The slot's first batch is cached by slot only (stable while the ranking reshuffles every
// 10 s). Symbols that enter the ranking later in the slot are fetched once as a small extra batch.
async function loadWindows(symbols: string[], end: number, feed: WindowFeed) {
  const first = await fetchWindows(symbols, end, feed, "base") as Record<string, Partial<Record<MoverWindow, number>>>;
  const missing = symbols.filter(symbol => !(symbol in first)).slice(0, 75);
  if (!missing.length) return first;
  const extra = await fetchWindows(missing, end, feed, "extra:" + missing.join(",")) as Record<string, Partial<Record<MoverWindow, number>>>;
  return { ...first, ...extra };
}

export async function withMoverWindows(ranking: MarketMoversResult, now = Date.now()): Promise<MarketMoversResult> {
  const rankedAt = Date.parse(ranking.lastUpdated ?? "");
  if (ranking.status !== "ok" || !Number.isFinite(rankedAt)) return ranking;
  let feed: WindowFeed = ranking.session === "overnight" ? "boats" : ranking.session === "regular" ? "iex" : "delayed_sip";
  const latest = Math.min(rankedAt, now - (feed==="iex" ? 0 : 15*60_000));
  let end = Math.floor(latest/windowRefreshMs)*windowRefreshMs;
  let phase = marketSessionState(new Date(end-oneMinute));
  if (ranking.session === "last-completed" && phase !== "regular") {
    // Market not in its regular session: show the last 2 hours before that session's close,
    // from full-market SIP history (older than 15 minutes, so allowed on the free plan).
    const close = ranking.sessionDate ? regularSessionEnd(ranking.sessionDate) : null;
    if (close === null || close > now - 15*60_000) return ranking;
    end = close; feed = "delayed_sip"; phase = "regular";
  }
  if (ranking.session==="last-completed" ? phase!=="regular" : phase!==ranking.session) return ranking;
  const symbols = [...new Set([...ranking.gainers,...ranking.losers].map(row=>row.symbol))]
    .filter(symbol=>parseMarketSymbols(symbol)!==null).sort();
  if (!symbols.length) return ranking;
  const moves = await loadWindows(symbols,end,feed);
  const enrich = (row: MarketMoversResult["gainers"][number]) => ({ ...row, windowMoves: moves[row.symbol] });
  return { ...ranking, gainers: ranking.gainers.map(enrich), losers: ranking.losers.map(enrich),
    windowAsOf: new Date(end).toISOString(), windowFeed: feed };
}
