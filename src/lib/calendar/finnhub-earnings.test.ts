import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { fetchFinnhubEarnings } from "./provider";

const env = { FINNHUB_API_KEY: "test_key_12345", RADAR_PRIVATE_SITE_ENABLED: "true", RADAR_FINNHUB_ENABLED: "true" };
const now = new Date("2026-12-18T15:00:00Z");
const body = { earningsCalendar: [
  { symbol: "NVDA", date: "2027-02-25", hour: "amc", quarter: 4 },
  { symbol: "NVDA", date: "2027-02-25", hour: "amc", quarter: 4 },
  { symbol: "TINY", date: "2027-01-10", hour: "bmo", quarter: 4 },
  { symbol: "BIG", date: "2027-01-12", hour: "bmo", quarter: 4, revenueEstimate: 5e9 },
  { symbol: "bad sym", date: "2027-01-12", revenueEstimate: 9e9 },
  { symbol: "AAPL", date: "2026-12-01", hour: "bmo", quarter: 4 },
  { symbol: "AAPL", date: "2027-01-29", hour: "", quarter: 9 },
] };
const fetcher = (async () => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } })) as typeof fetch;

describe("finnhub earnings calendar", () => {
  it("keeps wanted symbols inside the window, once each, with quarter and timing", async () => {
    const calendar = await fetchFinnhubEarnings(env, fetcher, now, new Set(["NVDA", "AAPL"]));
    expect(calendar.rows.map(r => [r.symbol, r.reportDate, r.quarter, r.timing])).toEqual([["NVDA", "2027-02-25", 4, "after the close"], ["BIG", "2027-01-12", 4, "before the open"], ["AAPL", "2027-01-29", undefined, undefined]]);
  });
  it("is unavailable without a key or on a failed request", async () => {
    expect((await fetchFinnhubEarnings({}, fetcher, now, new Set(["NVDA"]))).status).toBe("unavailable");
    expect((await fetchFinnhubEarnings(env, (async () => new Response("no", { status: 500 })) as typeof fetch, now, new Set(["NVDA"]))).status).toBe("unavailable");
  });
  it("asks in 3-day slices and reports partial when some fail", async () => {
    let n = 0;
    const flaky = (async () => (++n % 2 ? new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } }) : new Response("no", { status: 500 }))) as typeof fetch;
    const calendar = await fetchFinnhubEarnings(env, flaky, now, new Set(["NVDA"]));
    expect(n).toBeGreaterThan(20);
    expect(calendar.status).toBe("partial");
    expect(calendar.rows.map(r => r.symbol)).toEqual(["NVDA", "BIG"]);
  });
});
