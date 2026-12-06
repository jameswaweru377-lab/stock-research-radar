import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/private-session", () => ({ accessCookie: "owner", privateEnabled: () => true, ownerFor: () => true }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function requestChart() {
  return GET(new Request("https://example.test/api/market/chart?symbol=BBCI", { headers: { Cookie: "owner=test" } }));
}

function stubChartFeeds(sipBars: unknown[]) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T17:00:00Z"));
  vi.stubEnv("ALPACA_API_KEY", "test");
  vi.stubEnv("ALPACA_API_SECRET", "test");
  const fetcher = vi.fn(async (input: URL) => {
    const delayed = new URL(input).searchParams.get("feed") === "delayed_sip";
    return Response.json({ bars: delayed ? sipBars : [] });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

describe("stock chart provider fallback", () => {
  it("uses labeled delayed SIP candles when IEX returns an empty success", async () => {
    const fetcher = stubChartFeeds([{ t: "2026-12-04T16:30:00Z", o: 4, h: 4.15, l: 4, c: 4.1, v: 60 }]);
    const response = await requestChart();
    expect(await response.json()).toMatchObject({ status: "ok", feed: "delayed_sip", bars: [{ close: 4.1 }] });
    const urls = fetcher.mock.calls.map(([url]) => new URL(url).searchParams);
    expect(urls.map(params => params.get("feed"))).toEqual(["iex", "delayed_sip"]);
    expect(urls[1].get("end")).toBe("2026-12-04T16:45:00.000Z");
  });

  it("reports unavailable when neither feed has candles", async () => {
    stubChartFeeds([]);
    const response = await requestChart();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ status: "unavailable", bars: [] });
  });
});
