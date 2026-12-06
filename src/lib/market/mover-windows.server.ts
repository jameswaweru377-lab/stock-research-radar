import { unstable_cache } from "next/cache";
import { fetchWithoutRedirect } from "../fetch-without-redirect";
import { marketSessionState, marketSessionTradingDate } from "../studio/market-session";
import { parseBars } from "./chart-intervals";
import { parseMarketSymbols } from "./alpaca";
import { moverWindows, type MoverWindow } from "./mover-windows";
import type { MarketMoversResult } from "./alpaca-movers";

const windowRefreshMs = 300_000;
const oneMinute = 60_000;

export function calculateMoverWindows(raw: unknown, end: number) {
  const latestStart = end - oneMinute;
  const latestDate = new Date(latestStart);
  const phase = marketSessionState(latestDate);
  const date = marketSessionTradingDate(latestDate);
  const closes = new Map(parseBars(raw).map(bar => [Date.parse(bar.timestamp), bar.close]));
  const current = closes.get(latestStart);
  const moves: Partial<Record<MoverWindow, number>> = {};
  if (!current || phase === "closed" || !date) return moves;
  for (const [minutes] of moverWindows) {
    const earlier = latestStart - minutes * oneMinute;
    const time = new Date(earlier);
    const prior = closes.get(earlier);
    if (prior && marketSessionState(time) === phase && marketSessionTradingDate(time) === date) {
      moves[minutes] = (current / prior - 1) * 100;
    }
  }
  return moves;
}

type WindowFeed = "iex" | "delayed_sip" | "boats";

export function moverWindowCacheKey(end: number, feed: WindowFeed) {
  return ["mover-window-bars-1m-v1", String(end), feed] as const;
}

async function loadWindows(symbols: string[], end: number, feed: WindowFeed) {
  // Do not key this cache by the changing top-mover list. The first ranked
  // batch in a five-minute slot is reused for that slot, avoiding a new
  // provider request whenever the 10-second Movers ranking changes.
  const cached = unstable_cache(async () => {
    const key = process.env.ALPACA_API_KEY, secret = process.env.ALPACA_API_SECRET;
    if (!key || !secret) return {};
    const batches = [];
    // 75 symbols × 121 one-minute bars = 9,075 points, below Alpaca's 10,000-point page limit.
    for (let i=0; i<symbols.length; i+=75) {
      const batch = symbols.slice(i,i+75);
      batches.push((async () => {
        // 121 one-minute bars cover the current completed minute plus the full 120-minute lookback.
        const start = new Date(end-121*oneMinute).toISOString();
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
  }, [...moverWindowCacheKey(end,feed)], { revalidate: 300 });
  return cached();
}

export async function withMoverWindows(ranking: MarketMoversResult, now = Date.now()): Promise<MarketMoversResult> {
  const rankedAt = Date.parse(ranking.lastUpdated ?? "");
  if (ranking.status !== "ok" || !Number.isFinite(rankedAt)) return ranking;
  const feed = ranking.session === "overnight" ? "boats" : ranking.session === "regular" ? "iex" : "delayed_sip";
  const latest = Math.min(rankedAt, now - (feed==="iex" ? 0 : 15*60_000));
  const end = Math.floor(latest/windowRefreshMs)*windowRefreshMs;
  const phase = marketSessionState(new Date(end-oneMinute));
  if (ranking.session==="last-completed" ? phase!=="regular" : phase!==ranking.session) return ranking;
  const symbols = [...new Set([...ranking.gainers,...ranking.losers].map(row=>row.symbol))]
    .filter(symbol=>parseMarketSymbols(symbol)!==null).sort();
  if (!symbols.length) return ranking;
  const moves = await loadWindows(symbols,end,feed);
  const enrich = (row: MarketMoversResult["gainers"][number]) => ({ ...row, windowMoves: moves[row.symbol] });
  return { ...ranking, gainers: ranking.gainers.map(enrich), losers: ranking.losers.map(enrich),
    windowAsOf: new Date(end).toISOString(), windowFeed: feed };
}
