import { describe, expect, it, vi } from "vitest";
import { SEC_DISCOVERY_URL, normalizeSecCatalog, searchSecCatalog, parseDiscoveryQuery, fetchSecDiscoveryCatalog, getSecDiscoveryCatalog, secFilingUrl, type SecCatalog } from "./discovery-catalog";

const retrievedAt = "2026-11-28T16:00:00Z";
const fixture = (...rows: unknown[]) => ({ fields: ["cik", "name", "ticker", "exchange"], data: rows });
const config = {
  SEC_USER_AGENT: "Research Radar contact@research-radar.org",
  SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_mock",
  RADAR_SEC_LIMIT_TOKEN: "a".repeat(48),
};

describe("official SEC listing-association discovery", () => {
  it("validates fields and excludes OTC, unknown, malformed and conflicting identities, preserving distinct share classes", () => {
    const catalog = normalizeSecCatalog(fixture(
      [11, "Alpha Incorporated", "ALPH", "Nasdaq"],
      [11, "Alpha Incorporated", "ALPH", "Nasdaq"],
      [11, "Alpha Incorporated", "ALPH-B", "Nasdaq"],
      [12, "Beta Inc", "BETA", "NYSE"],
      [13, "Conflict", "CLASH", "NYSE"],
      [14, "Different issuer", "CLASH", "OTC"],
      [15, "One Name", "BAD1", "Nasdaq"],
      [15, "Another Name", "BAD2", "Nasdaq"],
      [16, "OTC issuer", "OTCA", "OTC"],
      [17, "Unverified exchange", "NULL", null],
      [18, "Malicious", "AT/../X", "Nasdaq"],
      [0, "Invalid CIK", "INVALID", "NYSE"],
      [19, "American eligible", "AMER", "NYSE American"],
    ), retrievedAt);
    expect(catalog.retrievedAt).toBe(retrievedAt);
    expect(catalog.records.map(r => r.symbol)).toEqual(["ALPH", "ALPH-B", "AMER", "BETA"]);
    expect(catalog.records[0]).toMatchObject({ cik: "0000000011", name: "Alpha Incorporated", exchange: "Nasdaq" });
    expect(catalog.coverage).toMatchObject({ sourceRows: 13, eligibleCount: 4, uniqueIssuers: 3, ambiguousTickers: 3 });
  });
  it("rejects malformed or oversized payloads and accepts explicitly reordered schema fields", () => {
    expect(() => normalizeSecCatalog({ data: [] }, retrievedAt)).toThrow();
    expect(() => normalizeSecCatalog(fixture(...Array.from({ length: 30001 }, () => [1, "A", "AA", "Nasdaq"])), retrievedAt)).toThrow();
    expect(() => normalizeSecCatalog(fixture([1, "OTC only", "ONLY", "OTC"]), retrievedAt)).toThrow();
    expect(normalizeSecCatalog({ fields: ["ticker", "cik", "exchange", "name"], data: [["ALPH", 11, "NYSE", "Alpha"]] }, retrievedAt).records[0].symbol).toBe("ALPH");
  });
  it("requires meaningful bounded input, ranks only text relevance, and limits results to 30", () => {
    expect(parseDiscoveryQuery("   ")).toBeNull();
    expect(parseDiscoveryQuery("A")).toBeNull();
    expect(parseDiscoveryQuery("!!")).toBeNull();
    expect(parseDiscoveryQuery("Q".repeat(81))).toBeNull();
    expect(parseDiscoveryQuery(" aa ")).toBe("aa");
    const catalog = normalizeSecCatalog(fixture(
      [101, "Alpha exact", "AL", "NYSE"],
      ...Array.from({ length: 40 }, (_, i) => [i + 200, "Alpha " + i, "AL" + i, "Nasdaq"]),
      [102, "Other Alpha", "ZZ", "NYSE"],
    ), retrievedAt);
    const search = searchSecCatalog(catalog, "al");
    expect(search.matches).toBe(42);
    expect(search.results).toHaveLength(30);
    expect(search.results[0].symbol).toBe("AL");
    expect(search.results.some(r => r.symbol === "ZZ")).toBe(false);
    expect(searchSecCatalog(catalog, "absent").results).toEqual([]);
  });
  it("builds an official issuer filing link only from a validated CIK", () => {
    const url = new URL(secFilingUrl("0000320193")!);
    expect(url.origin + url.pathname).toBe("https://www.sec.gov/edgar/browse/");
    expect(url.searchParams.get("CIK")).toBe("320193");
    expect(url.searchParams.get("owner")).toBe("exclude");
    expect(secFilingUrl("javascript:alert(1)")).toBeNull();
  });
});

describe("bounded SEC catalog retrieval", () => {
  it("does not access SEC before the shared limiter and monitored contact are configured", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(fetchSecDiscoveryCatalog({}, fetcher)).rejects.toThrow();
    await expect(fetchSecDiscoveryCatalog({ ...config, SEC_USER_AGENT: "Radar nobody@example.org" }, fetcher)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("reserves one shared slot and fetches the fixed official URL with a declared contact and no raw cache", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(0))
      .mockResolvedValueOnce(Response.json(fixture([11, "Alpha", "ALPH", "Nasdaq"])));
    const catalog: SecCatalog = await fetchSecDiscoveryCatalog(config, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[0][0])).toContain("/rpc/radar_reserve_sec_slot");
    expect(fetcher.mock.calls[1][0]).toBe(SEC_DISCOVERY_URL);
    expect(fetcher.mock.calls[1][1]).toMatchObject({ cache: "no-store", redirect: "manual", headers: { "User-Agent": config.SEC_USER_AGENT, Accept: "application/json" } });
    expect(catalog.records[0].symbol).toBe("ALPH");
    expect(Date.parse(catalog.retrievedAt)).toBeGreaterThan(0);
  });
  it("fails closed on limiter errors and overlong SEC payloads", async () => {
    const blocked = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(99999));
    await expect(fetchSecDiscoveryCatalog(config, blocked)).rejects.toThrow();
    expect(blocked).toHaveBeenCalledTimes(1);
    const oversized = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(0))
      .mockResolvedValueOnce(new Response("{}", { headers: { "content-length": "3000000" } }));
    await expect(fetchSecDiscoveryCatalog(config, oversized)).rejects.toThrow();
    expect(oversized).toHaveBeenCalledTimes(2);
    const streamed = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(0))
      .mockResolvedValueOnce(new Response("x".repeat(2 * 1024 * 1024 + 1)));
    await expect(fetchSecDiscoveryCatalog(config, streamed)).rejects.toThrow();
    expect(streamed).toHaveBeenCalledTimes(2);
  });
  it("coalesces warm requests and preserves retrieval provenance without a cached-config bypass", async () => {
    for (const [key, value] of Object.entries(config)) vi.stubEnv(key, value);
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(0))
      .mockResolvedValueOnce(Response.json(fixture([11, "Alpha", "ALPH", "Nasdaq"])));
    vi.stubGlobal("fetch", fetcher);
    try {
      const [first, second] = await Promise.all([getSecDiscoveryCatalog(), getSecDiscoveryCatalog()]);
      expect(first.status).toBe("ok");
      expect(second).toEqual(first);
      expect(await getSecDiscoveryCatalog()).toEqual(first);
      expect(fetcher).toHaveBeenCalledTimes(2);
      vi.stubEnv("SEC_USER_AGENT", "");
      expect((await getSecDiscoveryCatalog()).status).toBe("unavailable");
      expect(fetcher).toHaveBeenCalledTimes(2);
    } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
  });
});
