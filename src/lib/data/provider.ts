import { isSecUserAgentConfigured } from "../sec/client";
import { demoProvider } from "./demo-provider";
import { secProvider } from "./sec-provider";
import type { CoverageEntry, DataResult, StockDetail, StockSummary } from "./types";

export interface StockProvider {
  listStocks(): Promise<DataResult<StockSummary[]>>;
  getStock(symbol: string): Promise<DataResult<StockDetail>>;
  getCoverage(): Promise<CoverageEntry[]>;
}

export interface MarketPriceProvider {
  getDailyCloses(symbol: string, from: string, to: string): Promise<DataResult<ReadonlyArray<{ date: string; close: number; currency: string }>>>;
}

/**
 * Defaults to the real SEC-backed company universe once a monitored
 * SEC_USER_AGENT is configured on the server; otherwise falls back to the
 * small bundled demo list so the app still runs (clearly labeled "demo")
 * with no configuration at all.
 */
export function getStockProvider(provider?: StockProvider): StockProvider {
  if (provider) return provider;
  return isSecUserAgentConfigured(process.env.SEC_USER_AGENT) ? secProvider : demoProvider;
}
