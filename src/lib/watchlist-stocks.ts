import { unavailable } from "./data/quality";
import type { StockSummary } from "./data/types";
import type { SessionQuote } from "./market/session-quote";

type SavedCompany = { name: string; sector: string | null };

/**
 * Every saved stock, in the saved order. A stock with a research profile keeps it; any other
 * stock gets a plain summary from its listing name and its latest quote, so it is not left out.
 */
export function watchlistStocks(symbols: readonly string[], profiles: readonly StockSummary[], companies: Record<string, SavedCompany | undefined>, quotes: Record<string, SessionQuote | undefined>, now = Date.now()): StockSummary[] {
  const bySymbol = new Map(profiles.map(stock => [stock.symbol, stock]));
  return [...new Set(symbols)].map(symbol => bySymbol.get(symbol) ?? savedStock(symbol, companies[symbol], quotes[symbol], now));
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
    price: quote ? { status: now - Date.parse(quote.asOf) > OLD_PRICE ? "stale" : quote.status === "stale" ? "delayed" : "ok", data: quote.price, source: "Latest market quote", asOf: quote.asOf, retrievedAt: null, adjustmentMethod: "raw" } : unavailable("Market prices", "No current quote."),
    return1y: unavailable("Market prices", "No research profile yet."),
  };
}
