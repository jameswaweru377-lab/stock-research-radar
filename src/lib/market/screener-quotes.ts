import type { StockSummary } from "../data/types";
import type { AlpacaQuote } from "./alpaca";
import type { PerformanceEvidence } from "../studio/types";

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

/** The historical return is a separate daily-close observation, never derived from a trade quote. */
export function mergeScreenerPerformance(stock: StockSummary, evidence: PerformanceEvidence | undefined): StockSummary {
  if (!evidence || evidence.symbol !== stock.symbol) return stock;
  const value = evidence.returns["1y"];
  const date = evidence.asOf;
  const retrievedAt = evidence.retrievedAt;
  const usable = value !== null && Number.isFinite(value) && evidence.status !== "unavailable" &&
    date !== null && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
    retrievedAt !== null && Number.isFinite(Date.parse(retrievedAt)) && Date.parse(date) <= Date.parse(retrievedAt);
  return {
    ...stock,
    return1y: {
      status: usable ? evidence.status === "stale" ? "stale" : "ok" : "unavailable",
      data: usable ? value : null, source: evidence.source,
      asOf: usable ? date : null, retrievedAt, adjustmentMethod: "split",
      notes: ["Split-adjusted IEX price return through the displayed completed US session; excludes dividends.", ...(evidence.reason ? [evidence.reason] : [])],
    },
  };
}
