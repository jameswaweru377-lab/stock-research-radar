import type {DisplayQuote} from "@radar/market/display-quote";
import {currentSessionQuote, lastCloseQuote} from "@radar/market/session-quote";
import {watchMoveWindow, watchMoveWithClose} from "@radar/watch-move-coverage";

/** asOf is the time of a trade; closeDate is the New York date of a completed session's close. Only one is set. */
export type Price = {price: number | null; changePercent: number | null; asOf: string | null; closeDate: string | null; current: boolean};

/** The same price and move as the website's Watchlist, always from the same observation. */
export function readPrice(symbol: string, live: unknown, completed: DisplayQuote | undefined, now: Date): Price {
  const quote = lastCloseQuote(live, currentSessionQuote(live, symbol, now), now);
  const move = watchMoveWithClose(symbol, quote ?? undefined, completed, watchMoveWindow(now));
  const saved = completed?.symbol === symbol ? completed : undefined;
  if (saved && (!quote || (move && move !== quote))) return {price: saved.price, changePercent: move?.changePercent ?? null, asOf: null, closeDate: saved.date, current: false};
  if (!quote) return {price: null, changePercent: null, asOf: null, closeDate: null, current: false};
  const closed = quote.changeBasis === "completed-regular";
  return {price: quote.price, changePercent: move?.changePercent ?? null, asOf: closed ? null : quote.asOf, closeDate: closed ? quote.asOf.slice(0, 10) : null, current: quote.status === "current"};
}
export function sortByChange<T extends {price: Price}>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (b.price.changePercent ?? -Infinity) - (a.price.changePercent ?? -Infinity) || 0);
}
