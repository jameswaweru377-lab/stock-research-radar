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
  it("marks a price older than a day as old", () => {
    const [row] = watchlistStocks(["APA"], [], {}, { APA: { price: 38.37, previousClose: null, changePercent: null, asOf: "2026-12-12T21:00:00Z", previousCloseAsOf: null, status: "stale" } }, Date.parse("2026-12-17T07:00:00Z"));
    expect(row.price.status).toBe("stale");
  });
  it("falls back to the ticker when the listing name and quote have not loaded", () => {
    const [row] = watchlistStocks(["KNSA", "KNSA"], [], {}, {});
    expect(row).toMatchObject({ symbol: "KNSA", name: "KNSA", industry: "Not in the research list yet", price: { data: null, status: "unavailable" } });
  });
});
