import type { Box, MarketMapData, MapStock } from "./market-map";
import type { SessionQuote } from "./session-quote";
import { marketSessionDate, marketSessionOpen, previousMarketSessionDate } from "../studio/market-session";

export type MapMove = { change: number | null; asOf: string | null; source: "iex" | "delayed_sip" | "completed" | "unavailable" };
export type MapSize = "cap" | "move";
export const MAP_REFRESH_MS = 60_000;
const missing: MapMove = { change: null, asOf: null, source: "unavailable" };

/** Regular-session heatmap: only comparable trades from this session and the actual prior regular close.
 * Never mix the previous day's change into a live map. Outside trading, use the dated daily snapshot. */
export function mapMoves(data: MarketMapData | null, quotes: Record<string, SessionQuote>, now: Date): Record<string, MapMove> {
  const regular = marketSessionOpen(now);
  const day = marketSessionDate(now), prior = previousMarketSessionDate(now);
  return Object.fromEntries((data?.groups ?? []).flatMap(group => group.stocks.map(stock => {
    let move: MapMove = missing;
    if (!regular) {
      if (stock.change !== null && Number.isFinite(stock.change)) move = { change: stock.change, asOf: data!.session, source: "completed" };
    } else {
      const q = quotes[stock.symbol];
      if (q && q.status === "current" && q.session === "regular" && q.priceKind === "last-trade" &&
          (q.feed === "iex" || q.feed === "delayed_sip") && q.previousCloseAsOf &&
          marketSessionDate(new Date(q.previousCloseAsOf)) === prior &&
          marketSessionDate(new Date(q.asOf)) === day && marketSessionOpen(new Date(q.asOf)) &&
          q.changePercent !== null && Number.isFinite(q.changePercent)) {
        const age = now.valueOf() - Date.parse(q.asOf);
        if (age >= 0 && age <= (q.feed === "iex" ? 3 : 18) * 60_000) {
          move = { change: q.changePercent, asOf: q.asOf, source: q.feed };
        }
      }
    }
    return [stock.symbol, move];
  })));
}

/** The move mode allocates area by magnitude, with a readable minimum even for unavailable/flat rows.
 * It does not change the selected universe or the underlying company valuations. */
export function mapLayout(data: MarketMapData, moves: Record<string, MapMove>, mode: MapSize) {
  const weight = (stock: MapStock) => mode === "cap" ? stock.cap : Math.max(0.8, Math.abs(moves[stock.symbol]?.change ?? 0));
  return data.groups.map(group => {
    const stocks = [...group.stocks].sort((a, b) => weight(b) - weight(a));
    return { ...group, stocks, weights: stocks.map(weight), weight: stocks.reduce((sum, stock) => sum + weight(stock), 0) };
  }).sort((a, b) => b.weight - a.weight);
}

/** The header occupies at most 24 logical pixels or 28% for small groups. Tiles exactly fill the remaining area. */
export function sectorBody(box: Box): Box {
  return { x: 0, y: 0, w: box.w, h: box.h - Math.min(24, box.h * 0.28) };
}

/** Weighted move of the displayed companies ONLY, ignoring unavailable prices rather than treating them as zero.
 * The count is part of the meaning, particularly for a partially observed group. */
export function sectorMove(stocks: readonly MapStock[], moves: Record<string, MapMove>) {
  let pricedCap = 0, totalCap = 0, weighted = 0, priced = 0;
  for (const stock of stocks) {
    totalCap += stock.cap;
    const move = moves[stock.symbol];
    if (move?.change == null || !Number.isFinite(move.change)) continue;
    priced++;
    pricedCap += stock.cap;
    weighted += stock.cap * move.change;
  }
  return { change: pricedCap > 0 ? weighted / pricedCap : null, priced, total: stocks.length,
    capCoverage: totalCap > 0 ? pricedCap / totalCap : 0 };
}
