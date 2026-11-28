import { demoProvider } from "./demo-provider";
import type { CoverageEntry, DataResult, StockDetail, StockSummary } from "./types";

export interface StockProvider {
  listStocks(): Promise<DataResult<StockSummary[]>>;
  getStock(symbol: string): Promise<DataResult<StockDetail>>;
  getCoverage(): Promise<CoverageEntry[]>;
}

export interface MarketPriceProvider {
  getDailyCloses(symbol: string, from: string, to: string): Promise<DataResult<ReadonlyArray<{ date: string; close: number; currency: string }>>>;
}

export function getStockProvider(provider: StockProvider = demoProvider): StockProvider {
  return provider;
}
