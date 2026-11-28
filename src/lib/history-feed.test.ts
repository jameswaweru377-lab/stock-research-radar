import { describe, expect, it, vi, afterEach } from "vitest";
import { getAlpacaHistory, normalizeHistory, parseHistoryQuery, toHistoryCsv } from "./history-feed";
const query = { symbol: "TEST", start: "2024-01-01", end: "2024-01-31" };
const bar = { t: "2024-01-02T05:00:00Z", o: 10, h: 12, l: 9, c: 11, v: 400 };
const params = (values: Record<string, string>) => new URLSearchParams(values);
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("bounded read-only historical export", () => {
  it("accepts a single symbol and past dates", () => expect(parseHistoryQuery(params(query), new Date("2024-02-01T06:00:00Z"))).toEqual(query));
  it.each([{ symbol: "TEST,ABC" }, { start: "2024-02-30" }, { end: "2024-02-02" }, { start: "2019-01-01" }, { start: "2024-02-01" }])("rejects unsafe date or symbol query %j", change => expect(parseHistoryQuery(params({ ...query, ...change }), new Date("2024-02-01T03:00:00Z"))).toBeNull());
  it("labels validated daily OHLCV data", () => expect(toHistoryCsv(normalizeHistory({ bars: { TEST: [bar] }, next_page_token: null }, query))).toBe("date,open,high,low,close,volume,symbol\n2024-01-02,10,12,9,11,400,TEST\n"));
  it.each([{ bars: { TEST: [bar] }, next_page_token: "next" }, { bars: { TEST: [bar, bar] } }, { bars: { TEST: [{ ...bar, h: 8 }] } }, { bars: { TEST: [{ ...bar, v: -1 }] } }, { bars: { TEST: [{ ...bar, t: "2024-02-01T05:00:00Z" }] } }, { bars: {} }])("rejects partial or corrupt data %j", payload => expect(() => normalizeHistory(payload, query)).toThrow());
  it("does not make a network call if explicitly disabled", async () => {
    vi.stubEnv("ALPACA_HISTORY_ENABLED", "false");
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    await expect(getAlpacaHistory(query)).rejects.toThrow("not configured"); expect(fetcher).not.toHaveBeenCalled();
  });
  it("only contacts the data host with split adjustment and IEX feed", async () => {
    vi.stubEnv("ALPACA_HISTORY_ENABLED", "true"); vi.stubEnv("ALPACA_API_KEY", "test-key"); vi.stubEnv("ALPACA_API_SECRET", "test-secret");
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ bars: { TEST: [bar] } }) }); vi.stubGlobal("fetch", fetcher);
    await expect(getAlpacaHistory(query)).resolves.toHaveLength(1);
    const url = new URL(fetcher.mock.calls[0][0]); expect(url.hostname).toBe("data.alpaca.markets"); expect(url.pathname).toBe("/v2/stocks/bars"); expect(url.searchParams.get("feed")).toBe("iex"); expect(url.searchParams.get("adjustment")).toBe("split");
  });
});
