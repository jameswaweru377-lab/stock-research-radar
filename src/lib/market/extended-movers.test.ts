import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("./alpaca-movers", () => ({ getAlpacaMarketMovers: vi.fn() }));
vi.mock("./alpaca", async importOriginal => ({
  ...await importOriginal<typeof import("./alpaca")>(), getAlpacaSnapshots: vi.fn(),
}));

import { getAlpacaSnapshots } from "./alpaca";
import { getAlpacaMarketMovers, type MarketMoversResult } from "./alpaca-movers";
import { getExtendedMovers } from "./extended-movers.server";

const candidate = (symbol: string) => ({
  symbol, name: symbol, exchange: "NASDAQ", price: 123, change: 23, percentChange: 23,
  volume: null, turnover: null, splitAdjusted: true,
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("extended-hours movers", () => {
  it("ranks new extended observations and excludes prior-session prices", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T13:15:00Z"));
    const rank: MarketMoversResult = {
      status: "ok", source: "Alpaca consolidated SIP market-movers screener", feed: "SIP",
      session: "last-completed", sessionDate: "2026-12-04", lastUpdated: "2026-12-04T20:00:00Z",
      checkedAt: "2026-12-07T13:15:00Z", reason: null, gainers: [candidate("AAPL"), candidate("NVDA")], losers: [],
      coverage: { activeUsEquityAssets: 0, eligibleCommonStocks: 0, returnedSnapshots: 0, freshTrades: 0,
        staleOrInvalid: 0, missingSnapshots: 0, excludedAssets: 0, splitAdjustedStocks: 0, corporateActionsVerified: false },
    };
    vi.mocked(getAlpacaMarketMovers).mockResolvedValue(rank);
    vi.mocked(getAlpacaSnapshots).mockResolvedValue({
      AAPL: { symbol: "AAPL", price: 105, previousClose: 100, changePercent: 5, asOf: "2026-12-07T13:00:00Z", feed: "delayed_sip", priceKind: "last-trade" },
      NVDA: { symbol: "NVDA", price: 118, previousClose: 100, changePercent: 18, asOf: "2026-12-04T20:00:00Z", feed: "delayed_sip" },
    });
    const result = await getExtendedMovers();
    expect(result).toMatchObject({ status: "ok", scope: "extended-candidates", session: "pre-market", lastUpdated: "2026-12-07T13:00:00.000Z" });
    expect(result.gainers.map(({ symbol, percentChange }) => [symbol, percentChange])).toEqual([["AAPL", 5]]);
  });
});
