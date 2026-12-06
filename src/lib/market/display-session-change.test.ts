import { describe, expect, it } from "vitest";
import { displaySessionChange, formatSessionChange, snapshotCandleChange } from "./display-session-change";
import type { AlpacaQuote } from "./alpaca";

const at = "2026-12-04T20:59:00Z";
const reference = { asOf: "2026-12-04T20:59:59Z", feed: "iex" as const, previousClose: 150.58, previousCloseAsOf: "2026-12-03T05:00:00Z" };

describe("verified session change", () => {
  it("uses the same candle close in a quote surface and the chart even when the latest trade differs", () => {
    const quote: AlpacaQuote = {
      ...reference, symbol: "NVDA", price: 133.62, changePercent: -11.26,
      marketEvidence: {
        source: "Alpaca IEX snapshot", feed: "IEX", currency: "USD", adjustmentMethod: "raw",
        retrievedAt: reference.asOf, latestTrade: null, latestQuote: null, dailyBar: null, previousDailyBar: null,
        minuteBar: { asOf: at, session: "regular", status: "historical", open: 136, high: 137, low: 136, close: 136.52, volume: 20, vwap: null, tradeCount: 2 },
      },
    };
    const chart = displaySessionChange(136.52, at, "iex", reference);
    expect(snapshotCandleChange(quote)).toMatchObject({ ...chart, close: 136.52 });
    expect(formatSessionChange(chart?.percent)).toBe("−9.34%");
  });

  it("rejects missing candle prices, cross-feed baselines, and closes from the wrong session", () => {
    expect(displaySessionChange(undefined, at, "iex", reference)).toBeNull();
    expect(displaySessionChange(136.52, at, "delayed_sip", reference)).toBeNull();
    expect(displaySessionChange(136.52, at, "iex", {...reference, previousCloseAsOf: "2026-12-02T05:00:00Z"})).toBeNull();
    expect(displaySessionChange(136.52, at, "iex", {...reference, asOf: "2026-12-03T20:59:59Z"})).toBeNull();
    expect(formatSessionChange(null)).toBe("Change unavailable");
  });
});
