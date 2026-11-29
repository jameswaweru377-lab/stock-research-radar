import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSecDiscoveryCatalog, normalizeSecCatalog } from "../sec/discovery-catalog";
import { buildMarketDiscovery, createDailyMarketDiscoveryLoader, selectDailyCohort } from "./market-discovery";

vi.mock("../sec/discovery-catalog", async importOriginal => ({
  ...(await importOriginal<typeof import("../sec/discovery-catalog")>()),
  getSecDiscoveryCatalog: vi.fn(),
}));
const now = new Date("2026-11-28T12:00:00Z");
const retrievedAt = now.toISOString();
const config = { ALPACA_API_KEY: "test-secret-key", ALPACA_API_SECRET: "test-secret", ALPACA_HISTORY_ENABLED: "true" };
const catalog = (symbols: string[]) => normalizeSecCatalog({ fields: ["cik", "name", "ticker", "exchange"], data: symbols.map((symbol, i) => [i + 1, `Issuer ${symbol}`, symbol, "NYSE"]) }, retrievedAt);
const bar = (day: string, close = 100) => ({ t: `${day}T05:00:00Z`, o: close, h: close + 1, l: close - 1, c: close, v: 100 });
const series = (previous = 100, latest = 110) => [bar("2026-11-25", previous), bar("2026-11-27", latest)];
const fixture = () => {
  vi.mocked(getSecDiscoveryCatalog).mockResolvedValue({ status: "ok", catalog: catalog(["BET", "ALFA", "CHAR", "DEL", "SPY"]) });
};
const makeFetch = (data: object) => vi.fn<typeof fetch>(async () => Response.json(data));
beforeEach(() => vi.mocked(getSecDiscoveryCatalog).mockReset());
afterEach(() => vi.unstubAllEnvs());

describe("daily SEC catalog cohort", () => {
  it("scans the entire catalog every day, including curated symbols, with SPY used as reference", () => {
    const universe = catalog([...Array.from({ length: 80 }, (_, i) => `X${i}`), "NVDA", "SPY"]);
    const today = selectDailyCohort(universe, "2026-11-28");
    const tomorrow = selectDailyCohort(universe, "2026-11-29");

    expect(today.eligibleCount).toBe(81);
    expect(today.cohort).toHaveLength(81);
    expect(new Set(today.cohort.map(row => row.symbol)).size).toBe(81);
    expect(today.cohort.some(row => row.symbol === "NVDA")).toBe(true);
    expect(today.cohort.every(row => row.symbol !== "SPY")).toBe(true);
    expect(tomorrow).toEqual(today);
    expect(selectDailyCohort(universe, "2026-11-28")).toEqual(today);
    expect(selectDailyCohort(catalog(["SPY"]), "2026-11-28")).toMatchObject({ cohort: [], eligibleCount: 0 });
  });
});

describe("bounded price-only market discovery", () => {
  it("uses one read-only split-adjusted IEX request, matching last two completed SPY sessions, not scores", async () => {
    fixture();
    const fetcher = makeFetch({ bars: { SPY: series(100, 102), ALFA: series(100, 110), BET: series(100, 90), CHAR: [bar("2026-11-27")], DEL: series(100, 100) }, next_page_token: null });
    const result = await buildMarketDiscovery(now, config, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [input, init] = fetcher.mock.calls[0];
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe("https://data.alpaca.markets/v2/stocks/bars");
    expect(url.searchParams.get("symbols")).toBe("ALFA,BET,CHAR,DEL,SPY");
    expect(url.searchParams.get("feed")).toBe("sip");
    expect(url.searchParams.get("adjustment")).toBe("split");
    expect(url.searchParams.get("timeframe")).toBe("1Day");
    expect(url.searchParams.get("end")).toBe("2026-11-27T23:59:59Z");
    expect(Number(url.searchParams.get("limit"))).toBeLessThanOrEqual(10000);
    expect(init).toMatchObject({ cache: "no-store", redirect: "manual" });
    expect(result).toMatchObject({ status: "partial", sampleDate: "2026-11-28", asOf: "2026-11-27", previousSession: "2026-11-25", ageDays: 1,
      coverage: { catalogAssociations: 5, eligibleAssociations: 4, sampled: 4, aligned: 3, unavailable: 1, estimatedRotationDays: 1 } });
    expect(result.benchmarkReturn).toBeCloseTo(2);
    expect(result.rows.map(row => row.symbol)).toEqual(["ALFA", "DEL", "BET", "CHAR"]);
    expect(result.rows[0].returnPercent).toBeCloseTo(10);
    expect(result.rows[0].relativePercentPoints).toBeCloseTo(8);
    expect(result.rows[1].returnPercent).toBe(0);
    expect(result.rows.at(-1)).toMatchObject({ status: "unavailable", returnPercent: null, latestClose: null, relativePercentPoints: null });
    expect(JSON.stringify(result)).not.toContain("test-secret");
  });
  it("requests every eligible association in bounded groups, rejecting paginated or malformed groups", async () => {
    vi.mocked(getSecDiscoveryCatalog).mockResolvedValue({ status: "ok", catalog: catalog(Array.from({ length: 755 }, (_, i) => `X${i}`)) });
    for (const data of [{ bars: { SPY: series() }, next_page_token: "more" }, { bars: [] }, { bars: { SPY: series(), EXTRA: series() } }]) {
      const fetcher = makeFetch(data);
      const result = await buildMarketDiscovery(now, config, fetcher);
      expect(result.status).toBe("unavailable");
      expect(result.coverage).toMatchObject({ sampled: 755, aligned: 0, unavailable: 755, eligibleAssociations: 755, estimatedRotationDays: 1 });
      expect(result.rows.every(row => row.returnPercent === null)).toBe(true);
      expect(fetcher).toHaveBeenCalledTimes(4);
      const requested = fetcher.mock.calls.flatMap(([input]) => {
        const symbols = new URL(String(input)).searchParams.get("symbols")!.split(",");
        expect(symbols).toContain("SPY");
        expect(symbols.length).toBeLessThanOrEqual(251);
        return symbols.filter(symbol => symbol !== "SPY");
      });
      expect(requested).toHaveLength(755);
      expect(new Set(requested).size).toBe(755);
    }
  });
  it("scans all 7,655 eligible listings in bounded requests instead of rotating", async () => {
    const universe = Array.from({length: 7655}, (_, i) => `X${i}`);
    vi.mocked(getSecDiscoveryCatalog).mockResolvedValue({ status: "ok", catalog: catalog(universe) });
    const requested = new Set<string>();
    const fetcher = vi.fn<typeof fetch>(async input => {
      const symbols = new URL(String(input)).searchParams.get("symbols")!.split(",");
      symbols.filter(symbol => symbol !== "SPY").forEach(symbol => requested.add(symbol));
      return Response.json({ bars: Object.fromEntries(symbols.map(symbol => [symbol, series()])) });
    });
    const result = await buildMarketDiscovery(now, config, fetcher);
    expect(result.status).toBe("ok");
    expect(result.coverage).toMatchObject({ sampled: 7655, aligned: 7655, unavailable: 0, requestedGroups: 31 });
    expect(requested.size).toBe(7655);
    expect(result.rows).toHaveLength(7655);
    expect(fetcher).toHaveBeenCalledTimes(31);
  });
  it("keeps comparable data from successful groups and reports failures without exposing details or guessing symbol aliases", async () => {
    const universe = [...Array.from({ length: 501 }, (_, i) => `X${i}`), "BRK-B", "W.X"];
    vi.mocked(getSecDiscoveryCatalog).mockResolvedValue({ status: "ok", catalog: catalog(universe) });
    let calls = 0;
    const fetcher = vi.fn<typeof fetch>(async input => {
      const requested = new URL(String(input)).searchParams.get("symbols")!.split(",");
      expect(requested).not.toContain("BRK-B");
      expect(requested).not.toContain("BRK.B");
      expect(requested).not.toContain("W.X");
      calls++;
      if (calls === 2) return new Response("test-secret", { status: 400 });
      if (calls === 3) throw new DOMException("test-secret", "TimeoutError");
      return Response.json({ bars: Object.fromEntries(requested.map(symbol => [symbol, series()])) });
    });
    const result = await buildMarketDiscovery(now, config, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(result).toMatchObject({ status: "partial", asOf: "2026-11-27", coverage: { sampled: 503, aligned: 250, unavailable: 253, requestedGroups: 3, referenceGroups: 1, failedGroups: 2 } });
    expect(result.rows.filter(row => row.status === "ok").every(row => typeof row.retrievedAt === "string")).toBe(true);
    expect(result.rows.filter(row => row.status === "unavailable").every(row => row.latestClose === null)).toBe(true);
    expect(result.rows.find(row => row.symbol === "BRK-B")?.reason).toContain("mapping");
    expect(result.rows.some(row => row.reason?.includes("HTTP 400"))).toBe(true);
    expect(result.rows.some(row => row.reason?.includes("timed out"))).toBe(true);
    expect(JSON.stringify(result)).not.toContain("test-secret");
  });
  it("rejects all otherwise valid groups if their SPY closing prices or reference dates disagree", async () => {
    vi.mocked(getSecDiscoveryCatalog).mockResolvedValue({ status: "ok", catalog: catalog(Array.from({ length: 251 }, (_, i) => `X${i}`)) });
    for (const mismatch of [series(100, 112), [bar("2026-11-26"), bar("2026-11-27", 110)]]) {
      let calls = 0;
      const fetcher = vi.fn<typeof fetch>(async input => {
        const symbols = new URL(String(input)).searchParams.get("symbols")!.split(",");
        calls++;
        return Response.json({ bars: Object.fromEntries(symbols.map(symbol => [symbol, calls === 2 && symbol === "SPY" ? mismatch : series()])) });
      });
      const result = await buildMarketDiscovery(now, config, fetcher);
      expect(result).toMatchObject({ status: "unavailable", asOf: null, benchmarkReturn: null, coverage: { aligned: 0, unavailable: 251 } });
      expect(result.reason).toContain("disagree");
      expect(result.rows.every(row => row.returnPercent === null && row.retrievedAt !== null)).toBe(true);
    }
  });
  it("preserves categories and safe retrieval status for rejected groups without leaking upstream content", async () => {
    fixture();
    for (const [status, reason] of [[401, "authorization"], [429, "rate limit"], [503, "service"], [400, "HTTP 400"]] as const) {
      const fetcher = vi.fn<typeof fetch>(async () => new Response("test-secret", { status }));
      const result = await buildMarketDiscovery(now, config, fetcher);
      expect(result.status).toBe("unavailable");
      expect(result.reason).toContain(reason);
      expect(result.retrievedAt).toBeNull();
      expect(result.rows.every(row => row.retrievedAt === null)).toBe(true);
      expect(JSON.stringify(result)).not.toContain("test-secret");
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });
  it("rejects stale or duplicate benchmark data, and never substitutes an older symbol-specific session", async () => {
    fixture();
    const stale = await buildMarketDiscovery(now, config, makeFetch({ bars: { SPY: [bar("2026-11-24"), bar("2026-11-25")] } }));
    expect(stale).toMatchObject({ status: "unavailable", asOf: null, lastObservedSession: "2026-11-25", ageDays: 3, benchmarkReturn: null });
    const duplicate = await buildMarketDiscovery(now, config, makeFetch({ bars: { SPY: [bar("2026-11-27"), bar("2026-11-27")] } }));
    expect(duplicate.status).toBe("unavailable");
    const result = await buildMarketDiscovery(now, config, makeFetch({ bars: { SPY: series(), ALFA: [bar("2026-11-24"), bar("2026-11-27")], BET: [bar("2026-11-25"), bar("2026-11-27", 0)], CHAR: [bar("2026-11-25"), bar("2026-11-28")], DEL: series() } }));
    expect(result.coverage.aligned).toBe(1);
    expect(result.rows.map(row => row.symbol)).toEqual(["DEL", "ALFA", "BET", "CHAR"]);
  });
  it("does not retrieve data without authorization, catalog, or a candidate cohort; sanitizes provider failures", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => { throw new Error("test-secret"); });
    const noAuth = await buildMarketDiscovery(now, {}, fetcher);
    expect(noAuth.status).toBe("unavailable");
    expect(getSecDiscoveryCatalog).not.toHaveBeenCalled();
    vi.mocked(getSecDiscoveryCatalog).mockResolvedValue({ status: "unavailable", reason: "not ready" });
    expect((await buildMarketDiscovery(now, config, fetcher)).status).toBe("unavailable");
    vi.mocked(getSecDiscoveryCatalog).mockResolvedValue({ status: "ok", catalog: catalog(["SPY"]) });
    expect((await buildMarketDiscovery(now, config, fetcher)).coverage.sampled).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
    fixture();
    expect(JSON.stringify(await buildMarketDiscovery(now, config, fetcher))).not.toContain("test-secret");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("excludes the current New York date even after close, and bounds response payload size", async () => {
    fixture();
    const afterClose = new Date("2026-11-27T23:00:00Z");
    const fetcher = makeFetch({ bars: { SPY: [bar("2026-11-25"), bar("2026-11-27")] } });
    const result = await buildMarketDiscovery(afterClose, config, fetcher);
    expect(result.status).toBe("unavailable");
    expect(new URL(String(fetcher.mock.calls[0][0])).searchParams.get("end")).toBe("2026-11-26T23:59:59Z");
    const oversized = vi.fn<typeof fetch>(async () => new Response("x".repeat(1536 * 1024 + 1)));
    expect((await buildMarketDiscovery(now, config, oversized)).status).toBe("unavailable");
  });
  it("retries a failed same-day scan after a cooldown rather than caching it until tomorrow", async () => {
    fixture();
    const fetcher = makeFetch({ bars: { SPY: series(), ALFA: series() } });
    const failed = await buildMarketDiscovery(now, {}, fetcher);
    const recovered = await buildMarketDiscovery(now, config, fetcher);
    const refresh = vi.fn<(date: Date) => Promise<typeof failed>>().mockResolvedValueOnce(failed).mockResolvedValueOnce(recovered);
    let clock = 0;
    const load = createDailyMarketDiscoveryLoader(refresh, () => clock);
    expect((await load(now)).status).toBe("unavailable");
    clock = 30_000;
    expect((await load(now)).status).toBe("unavailable");
    clock = 301_000;
    expect((await load(now)).status).toBe("partial");
    expect(refresh).toHaveBeenCalledTimes(2);
  });
  it("coalesces same-day requests including failure results, refreshes the next New York date", async () => {
    fixture();
    const fetcher = makeFetch({ bars: { SPY: series(), ALFA: series() } });
    const refresh = vi.fn((date: Date) => buildMarketDiscovery(date, config, fetcher));
    const load = createDailyMarketDiscoveryLoader(refresh);
    const [a, b] = await Promise.all([load(now), load(new Date("2026-11-29T04:59:00Z"))]);
    expect(a).toEqual(b);
    await load(now);
    expect(refresh).toHaveBeenCalledTimes(1);
    await load(new Date("2026-11-29T05:00:00Z"));
    expect(refresh).toHaveBeenCalledTimes(2);
    const failed = vi.fn((date: Date) => buildMarketDiscovery(date, {}, fetcher));
    const failedLoader = createDailyMarketDiscoveryLoader(failed);
    await failedLoader(now);
    await failedLoader(now);
    expect(failed).toHaveBeenCalledTimes(1);
  });
});

it("derives aligned weekly and monthly comparisons rather than guessing missing periods", async()=>{
 fixture();
 const history=[{...bar("2026-10-27",80),t:"2026-10-27T04:00:00Z"},bar("2026-11-20",100),...series(105,110)];
 const reference=[{...bar("2026-10-27",100),t:"2026-10-27T04:00:00Z"},bar("2026-11-20",100),...series(100,100)];
 const r=await buildMarketDiscovery(now,config,makeFetch({bars:{SPY:reference,ALFA:history,BET:series()}}));
 expect(r.rows.find(x=>x.symbol==="ALFA")?.trend).toMatchObject({weekRelative:10,monthRelative:37.5});
 expect(r.rows.find(x=>x.symbol==="BET")?.trend?.monthRelative).toBeNull();
});
