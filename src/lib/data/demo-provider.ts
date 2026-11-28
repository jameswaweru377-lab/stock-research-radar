import type { StockProvider } from "./provider";
import { researchProfiles } from "./seed";
import { normalizeSymbol } from "./symbol";
import { unavailable } from "./quality";
import type { DataResult, StockDetail } from "./types";

function demo<T>(data: T): DataResult<T> {
  return { status: "demo", data, source: "Bundled research seed", asOf: null, retrievedAt: null, adjustmentMethod: null };
}

const marketViews = [
  ...["1d", "3d", "5d", "1m", "3m", "6m", "1y", "5y", "10y"].map(window => `${window} return`),
  "Latest USD quote", "Intraday", "Premarket", "After-hours", "Market status",
];

export const demoProvider: StockProvider = {
  async listStocks() {
    return demo(researchProfiles);
  },
  async getStock(symbol) {
    const normalized = normalizeSymbol(symbol);
    const record = researchProfiles.find(row => row.symbol === normalized);
    return record ? demo(record) : unavailable<StockDetail>("Bundled research seed", "No research profile in this release.");
  },
  async getCoverage() {
    return [
      { view: "Company research profiles", result: demo(researchProfiles.length), detail: `${researchProfiles.length} hand-curated research names and questions.` },
      ...marketViews.map(view => ({
        view,
        result: unavailable("Market prices", "No permitted feed configured."),
        detail: "No verified or imported observations.",
      })),
      ...["Financial statements", "Technical indicators", "Ownership and dilution", "Catalysts and filing history", "USD/KES conversion"].map(view => ({
        view,
        result: unavailable("Research coverage", "No data source connected for this view."),
        detail: "Available in a later phase once the required source is connected.",
      })),
    ];
  },
};
