import { describe, expect, it } from "vitest";
import { getStockProvider } from "../data/provider";
import { mergeScreenerQuote } from "./screener-quotes";
import type { AlpacaQuote } from "./alpaca";

const now = "2026-11-27T20:00:00Z";
const quote: AlpacaQuote = { symbol: "EXEL", price: 25, asOf: "2026-11-27T19:59:00Z", previousClose: null, changePercent: null };

async function stock() {
  const result = await getStockProvider().getStock("EXEL");
  if (!result.data) throw Error("Missing research fixture");
  return result.data;
}

describe("screener quote provenance", () => {
  it("retains the actual trade and retrieval timestamps for valid IEX quotes", async () => {
    const result = mergeScreenerQuote(await stock(), quote, now, false);
    expect(result.price).toMatchObject({ status: "ok", data: 25, asOf: quote.asOf, retrievedAt: now, source: "Alpaca IEX" });
    expect(result.return1y.data).toBeNull();
  });
  it("marks an observation older than 24 hours stale", async () => {
    const result = mergeScreenerQuote(await stock(), { ...quote, asOf: "2026-11-25T20:00:00Z" }, now, false);
    expect(result.price.status).toBe("stale");
  });
  it("keeps the last quote stale after refresh failure", async () => {
    expect(mergeScreenerQuote(await stock(), quote, now, true).price.status).toBe("stale");
  });
  it("leaves mismatched, non-finite, future-dated or missing observations unavailable", async () => {
    const original = await stock();
    for (const observation of [
      undefined, { ...quote, symbol: "EPAM" }, { ...quote, price: NaN },
      { ...quote, price: 0 }, { ...quote, asOf: "invalid" },
      { ...quote, asOf: "2026-11-28T20:00:00Z" }
    ]) expect(mergeScreenerQuote(original, observation, now, false)).toEqual(original);
  });
  it("does not infer a retrieval timestamp", async () => {
    const original = await stock();
    expect(mergeScreenerQuote(original, quote, null, false)).toEqual(original);
  });
});
