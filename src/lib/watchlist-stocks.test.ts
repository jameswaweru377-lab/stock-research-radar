import { describe, expect, it } from "vitest";
import { unavailable } from "./data/quality";
import { watchlistStocks } from "./watchlist-stocks";

const profile = { symbol: "AAPL", name: "Apple Inc.", sector: "Technology", industry: "Consumer electronics", price: unavailable<number>("Market prices", "none"), return1y: unavailable<number>("Market prices", "none") };

describe("watchlistStocks", () => {
  it("keeps saved stocks that have no research profile", () => {
    const rows = watchlistStocks(["APA", "AAPL"], [profile], { APA: { name: "APA Corporation", sector: "Energy" } }, { APA: { price: 38.37, previousClose: 38.05, changePercent: 0.83, asOf: "2026-12-16T23:56:33Z", previousCloseAsOf: null, status: "stale" } }, Date.parse("2026-12-17T07:00:00Z"));
    expect(rows.map(row => row.symbol)).toEqual(["APA", "AAPL"]);
    expect(rows[1]).toBe(profile);
    expect(rows[0]).toMatchObject({ name: "APA Corporation", sector: "Energy", industry: "Energy", price: { data: 38.37, status: "delayed", asOf: "2026-12-16T23:56:33Z" } });
    expect(rows[0].return1y.data).toBeNull();
  });
  it("gives a research profile with no price the latest quote", () => {
    const quote = { price: 328.85, previousClose: 327.67, changePercent: 0.36, asOf: "2026-12-17T08:50:00Z", previousCloseAsOf: null, status: "current" as const };
    const priced = { ...profile, symbol: "BBIO", price: { status: "ok" as const, data: 91.24, source: "Profile", asOf: "2026-12-16", retrievedAt: null, adjustmentMethod: "raw" } };
    const rows = watchlistStocks(["AAPL", "BBIO"], [profile, priced], {}, { AAPL: quote, BBIO: quote }, Date.parse("2026-12-17T09:00:00Z"));
    expect(rows[0]).toMatchObject({ name: "Apple Inc.", industry: "Consumer electronics", price: { data: 328.85, status: "ok", source: "Latest market quote" } });
    expect(rows[1]).toBe(priced);
  });
  it("marks a price older than a day as old", () => {
    const [row] = watchlistStocks(["APA"], [], {}, { APA: { price: 38.37, previousClose: null, changePercent: null, asOf: "2026-12-12T21:00:00Z", previousCloseAsOf: null, status: "stale" } }, Date.parse("2026-12-17T07:00:00Z"));
    expect(row.price.status).toBe("stale");
  });
  it("falls back to the ticker when the listing name and quote have not loaded", () => {
    const [row] = watchlistStocks(["KNSA", "KNSA"], [], {}, {});
    expect(row).toMatchObject({ symbol: "KNSA", name: "KNSA", industry: "Not in the research list yet", price: { data: null, status: "unavailable" } });
  });
});
