import { describe, expect, it } from "vitest";
import { normalizeAlpacaSnapshots, parseMarketSymbols } from "./alpaca";

describe("Alpaca IEX snapshot normalization", () => {
  it("uses the latest trade and preserves its source timestamp", () => {
    const quotes = normalizeAlpacaSnapshots({
      AAPL: { latestTrade: { p: 210, t: "2026-11-28T15:30:00Z" }, prevDailyBar: { c: 200 } },
    });
    expect(quotes.AAPL).toMatchObject({ symbol: "AAPL", price: 210, previousClose: 200 });
    expect(quotes.AAPL.changePercent).toBeCloseTo(5, 8);
    expect(quotes.AAPL.asOf).toBe("2026-11-28T15:30:00Z");
  });
  it("does not invent a quote when a snapshot has no valid latest trade", () => {
    expect(normalizeAlpacaSnapshots({
      AAPL: { prevDailyBar: { c: 200 } },
      MSFT: { latestTrade: { p: 0, t: "2026-11-28T15:30:00Z" } },
      TSLA: { latestTrade: { p: 300, t: "not-a-date" } },
    })).toEqual({});
  });
  it("validates, normalizes and caps symbol batches to 30", () => {
    expect(parseMarketSymbols("aapl, MSFT,AAPL")).toEqual(["AAPL", "MSFT"]);
    expect(parseMarketSymbols("AAPL, bad symbol")).toBeNull();
    expect(parseMarketSymbols(Array.from({ length: 31 }, (_, i) => "S" + i).join(","))).toBeNull();
    expect(parseMarketSymbols(null)).toBeNull();
  });
});

it("preserves a provider previous-session bar timestamp without inventing one",()=>{
 const quotes=normalizeAlpacaSnapshots({
  AAPL:{latestTrade:{p:210,t:"2026-11-30T15:20:00Z"},prevDailyBar:{c:200,t:"2026-11-27T05:00:00Z"}},
  MSFT:{latestTrade:{p:300,t:"2026-11-30T15:20:00Z"},prevDailyBar:{c:290,t:"bad"}},
 });
 expect(quotes.AAPL.previousCloseAsOf).toBe("2026-11-27T05:00:00Z");
 expect(quotes.MSFT.previousCloseAsOf).toBeNull();
});
