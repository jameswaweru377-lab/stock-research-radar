import type { StockSummary } from "../data/types";
import type { AlpacaQuote } from "./alpaca";

/** Keep source timestamps intact. A 24-hour age threshold is a research display policy,
 * not a statement that a user is entitled to current or consolidated market data. */
export function mergeScreenerQuote(stock: StockSummary, quote: AlpacaQuote | undefined, retrievedAt: string | null, refreshFailed: boolean): StockSummary {
  if (!quote || quote.symbol !== stock.symbol || !Number.isFinite(quote.price) || quote.price <= 0 || !retrievedAt) return stock;
  const asOf = Date.parse(quote.asOf);
  const retrieved = Date.parse(retrievedAt);
  if (!Number.isFinite(asOf) || !Number.isFinite(retrieved) || asOf > retrieved + 60_000) return stock;
  return {
    ...stock,
    price: {
      status: refreshFailed || retrieved - asOf > 86_400_000 ? "stale" : "ok",
      data: quote.price,
      source: "Alpaca IEX",
      asOf: quote.asOf,
      retrievedAt,
      adjustmentMethod: null,
      notes: ["Latest eligible IEX trade, not consolidated US market data.", "Observations older than 24 hours or retained after refresh failure are labeled stale."],
    },
  };
}
