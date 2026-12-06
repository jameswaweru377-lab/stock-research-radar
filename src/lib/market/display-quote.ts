import type { MarketListing } from "./listing-browser";

export type DisplayQuote = {
  symbol: string;
  price: number;
  change: number | null;
  changePercent: number | null;
  date: string;
  volume: number;
  source: "Completed SIP session";
};

/** The same split-adjusted daily session used by the Markets listings.
 * Never substitute an IEX candle or an extended-hours midpoint. */
export function listingDisplayQuote(symbol: string, session: MarketListing["session"]): DisplayQuote | null {
  if (!session || !Number.isFinite(session.close) || session.close <= 0) return null;
  const pct = session.change;
  const changePercent = pct !== null && Number.isFinite(pct) && pct > -100 ? pct : null;
  return {
    symbol, price: session.close, changePercent,
    change: changePercent === null ? null : session.close - session.close / (1 + changePercent / 100),
    date: session.date, volume: session.volume, source: "Completed SIP session",
  };
}
