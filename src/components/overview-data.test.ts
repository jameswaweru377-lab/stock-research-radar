import { describe, expect, it } from "vitest";
import { summarizeSectors, readQuoteSnapshot } from "./overview-data";

describe("overview sector chart", () => {
  it("displays the actual number of profiles by sector, descending then alphabetically", () => {
    expect(summarizeSectors([
      { sector: "Technology" },
      { sector: "Healthcare" },
      { sector: "Technology" },
      { sector: "Industrials" },
    ])).toEqual([
      { sector: "Technology", count: 2, share: 50 },
      { sector: "Healthcare", count: 1, share: 25 },
      { sector: "Industrials", count: 1, share: 25 },
    ]);
  });

  it("returns an empty distribution for an empty universe", () => {
    expect(summarizeSectors([])).toEqual([]);
  });
});

describe("overview IEX snapshots", () => {
  const asOf = "2026-11-27T15:30:00Z";
  const retrievedAt = "2026-11-28T10:00:00Z";
  const quote = (symbol: string, price: number | null, date: string = asOf) => ({
    symbol, price, asOf: date, previousClose: null, changePercent: null,
  });

  it("counts only valid timestamped quotes within the requested research universe", () => {
    const payload = {
      status: "ok",
      source: "Alpaca IEX",
      feed: "IEX",
      retrievedAt,
      quotes: {
        EXEL: quote("EXEL", 25),
        EPAM: quote("EPAM", null),
        ANF: quote("ANF", 30, "not-a-date"),
        CHKP: quote("CHKP", 0),
        MSFT: quote("MSFT", 150),
        VNT: quote("WRONG", 40),
      },
      notes: [],
    };
    expect(readQuoteSnapshot(payload, ["EXEL", "EPAM", "ANF", "CHKP", "VNT"])).toEqual({
      quotes: [{ symbol: "EXEL", price: 25, asOf }],
      retrievedAt,
      source: "Alpaca IEX",
    });
  });

  it("does not promote an unavailable or undated snapshot to usable market data", () => {
    expect(readQuoteSnapshot({ status: "unavailable", reason: "Not configured" }, ["EXEL"])).toBeNull();
    expect(readQuoteSnapshot({
      status: "ok", source: "Alpaca IEX", feed: "IEX",
      quotes: { EXEL: quote("EXEL", 25) },
    }, ["EXEL"])).toBeNull();
  });

  it("distinguishes a successful response with no quotes from a failed request", () => {
    expect(readQuoteSnapshot({
      status: "ok", source: "Alpaca IEX", feed: "IEX", retrievedAt, quotes: {},
    }, ["EXEL"])).toEqual({ quotes: [], retrievedAt, source: "Alpaca IEX" });
  });

  it("keeps outside-hours delayed and overnight prices with their own source instead of dropping them", () => {
    for (const [source, feed] of [["Alpaca consolidated delayed SIP", "delayed_sip"], ["Alpaca overnight indicative feed", "overnight"], ["Alpaca mixed market-data feeds", "mixed"]]) {
      expect(readQuoteSnapshot({ status: "ok", source, feed, retrievedAt, quotes: { EXEL: quote("EXEL", 25) } }, ["EXEL"]))
        .toEqual({ quotes: [{ symbol: "EXEL", price: 25, asOf }], retrievedAt, source });
    }
    expect(readQuoteSnapshot({ status: "ok", source: "Somewhere else", feed: "IEX", retrievedAt, quotes: { EXEL: quote("EXEL", 25) } }, ["EXEL"])).toBeNull();
  });
});
