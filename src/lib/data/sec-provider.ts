import type { StockProvider } from "./provider";
import type { CoverageEntry, DataResult, StockDetail, StockSummary } from "./types";
import { unavailable } from "./quality";
import { normalizeSymbol } from "./symbol";
import { listSecCompanies, type SecCompanySummary } from "../sec/service";

const sampleSize = 24;

function toSummary(company: SecCompanySummary): StockSummary {
  return {
    symbol: company.symbol,
    name: company.name,
    sector: "Unavailable",
    industry: "Unavailable",
    price: unavailable("Market prices", "No approved quote feed is connected."),
    return1y: unavailable("Market prices", "Comparable split-adjusted historical closes are unavailable."),
  };
}

/**
 * Picks a bounded, rotating slice of the full SEC company list so the homepage
 * and the default (no-search) screener view have something to show without
 * anyone hand-picking which companies appear. It rotates by day of year so the
 * same names are not pinned in place, and it is labeled as a sample everywhere
 * it is shown — never as a ranking or a recommendation.
 */
function rotatingSample(companies: SecCompanySummary[], size: number): SecCompanySummary[] {
  if (companies.length === 0) return [];
  const dayOfYear = Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 86_400_000);
  const offset = dayOfYear % companies.length;
  const bounded = Math.min(size, companies.length);
  return Array.from({ length: bounded }, (_, index) => companies[(offset + index) % companies.length]);
}

export const secProvider: StockProvider = {
  async listStocks(): Promise<DataResult<StockSummary[]>> {
    const result = await listSecCompanies();
    if (result.status !== "ok") return unavailable<StockSummary[]>("SEC company ticker file", result.reason);
    const sample = rotatingSample(result.companies, sampleSize);
    return {
      status: "ok",
      data: sample.map(toSummary),
      source: "SEC company ticker file — rotating sample, search to explore all " + result.total.toLocaleString() + " companies",
      asOf: result.retrievedAt,
      retrievedAt: result.retrievedAt,
      adjustmentMethod: null,
      coverage: result.total,
    };
  },
  async getStock(symbol: string): Promise<DataResult<StockDetail>> {
    const normalized = normalizeSymbol(symbol);
    if (!normalized) return unavailable<StockDetail>("SEC company ticker file", "Not a recognized ticker format.");
    const result = await listSecCompanies(normalized);
    if (result.status !== "ok") return unavailable<StockDetail>("SEC company ticker file", result.reason);
    const match = result.companies.find(company => company.symbol === normalized);
    if (!match) return unavailable<StockDetail>("SEC company ticker file", "Ticker is not present in the SEC company ticker file.");
    return {
      status: "ok",
      source: "SEC company ticker file",
      asOf: result.retrievedAt,
      retrievedAt: result.retrievedAt,
      adjustmentMethod: null,
      data: {
        ...toSummary(match),
        question: "Review the reported fundamentals and recent filings below before forming a view.",
        risk: "No hand-written risk note exists for this company. Rely on the reported financial facts and filings, and your own research, rather than this profile alone.",
      },
    };
  },
  async getCoverage(): Promise<CoverageEntry[]> {
    const result = await listSecCompanies();
    const universeResult: DataResult<number> = result.status === "ok"
      ? { status: "ok", data: result.total, source: "SEC company ticker file", asOf: result.retrievedAt, retrievedAt: result.retrievedAt, adjustmentMethod: null }
      : unavailable<number>("SEC company ticker file", result.reason);
    const marketViews = [
      ...["1d", "3d", "5d", "1m", "3m", "6m", "1y", "5y", "10y"].map(window => `${window} return`),
      "Latest USD quote", "Intraday", "Premarket", "After-hours", "Market status",
    ];
    return [
      { view: "Company search universe", result: universeResult, detail: "Every SEC-registered filer with a ticker, searchable by symbol or name — not a hand-picked list." },
      ...marketViews.map(view => ({
        view,
        result: unavailable<number>("Market prices", "No permitted feed configured."),
        detail: "No verified or imported observations.",
      })),
      ...["Financial statements", "Technical indicators", "Ownership and dilution", "Catalysts and filing history", "USD/KES conversion"].map(view => ({
        view,
        result: unavailable<number>("Research coverage", "No data source connected for this view."),
        detail: "Available in a later phase once the required source is connected.",
      })),
    ];
  },
};
