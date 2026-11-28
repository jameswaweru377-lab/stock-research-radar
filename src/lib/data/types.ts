export type DataStatus = "ok" | "delayed" | "stale" | "unavailable" | "error" | "demo" | "imported";

export type DataResult<T> = {
  status: DataStatus;
  data: T | null;
  source: string;
  asOf: string | null;
  retrievedAt: string | null;
  adjustmentMethod: string | null;
  notes?: string[];
  coverage?: number;
};

export type StockSummary = {
  symbol: string;
  name: string;
  sector: string;
  industry: string;
  price: DataResult<number>;
  return1y: DataResult<number>;
};

export type StockDetail = StockSummary & { question: string; risk: string };
export type CoverageEntry = { view: string; result: DataResult<unknown>; detail: string };
