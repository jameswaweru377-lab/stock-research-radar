import { unavailable } from "./data/quality";
import type { StockSummary } from "./data/types";
import type { SessionQuote } from "./market/session-quote";

type SavedCompany = { name: string; sector: string | null };

/**
 * Every saved stock, in the saved order. A stock with a research profile keeps it, and takes the
 * latest quote when the profile has no price; any other stock gets a plain summary from its listing
 * name and its latest quote, so it is not left out.
 */
export function watchlistStocks(symbols: readonly string[], profiles: readonly StockSummary[], companies: Record<string, SavedCompany | undefined>, quotes: Record<string, SessionQuote | undefined>, now = Date.now()): StockSummary[] {
  const bySymbol = new Map(profiles.map(stock => [stock.symbol, stock]));
  return [...new Set(symbols)].map(symbol => {
    const profile = bySymbol.get(symbol), quote = quotes[symbol];
    if (!profile) return savedStock(symbol, companies[symbol], quote, now);
    return profile.price.data === null && quote ? { ...profile, price: quotePrice(quote, now) } : profile;
  });
}

/** Older than a day is marked old, the same rule reports use. */
const OLD_PRICE = 24 * 60 * 60_000;

function savedStock(symbol: string, company: SavedCompany | undefined, quote: SessionQuote | undefined, now: number): StockSummary {
  const sector = company?.sector ?? "";
  return {
    symbol,
    name: company?.name ?? symbol,
    sector,
    industry: sector || "Not in the research list yet",
    price: quote ? quotePrice(quote, now) : unavailable("Market prices", "No current quote."),
    return1y: unavailable("Market prices", "No research profile yet."),
  };
}

function quotePrice(quote: SessionQuote, now: number): StockSummary["price"] {
  return { status: now - Date.parse(quote.asOf) > OLD_PRICE ? "stale" : quote.status === "stale" ? "delayed" : "ok", data: quote.price, source: "Latest market quote", asOf: quote.asOf, retrievedAt: null, adjustmentMethod: "raw" };
}
