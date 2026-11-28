import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSecDiscoveryCatalog, normalizeSecCatalog } from "../../../lib/sec/discovery-catalog";
import { GET } from "./route";

vi.mock("../../../lib/sec/discovery-catalog", async importOriginal => ({
  ...(await importOriginal<typeof import("../../../lib/sec/discovery-catalog")>()),
  getSecDiscoveryCatalog: vi.fn(),
}));
const request = (query: string) => new Request("https://research.example/api/discover?q=" + encodeURIComponent(query));
beforeEach(() => vi.mocked(getSecDiscoveryCatalog).mockReset());

describe("discovery API", () => {
  it("blocks broad/invalid search before calling SEC catalog", async () => {
    for (const query of ["", "a", "?", "x".repeat(81)]) expect((await GET(request(query))).status).toBe(400);
    expect(getSecDiscoveryCatalog).not.toHaveBeenCalled();
  });
  it("returns only bounded matches, source, timestamp and eligible catalog coverage", async () => {
    const catalog = normalizeSecCatalog({ fields: ["cik", "name", "ticker", "exchange"], data: [
      [11, "NVIDIA Corp", "NVDA", "Nasdaq"], [12, "NVIDIA example", "NVDQ", "Nasdaq"], [13, "Other", "ZZZZ", "NYSE"],
    ] }, "2026-11-28T14:00:00Z");
    vi.mocked(getSecDiscoveryCatalog).mockResolvedValue({ status: "ok", catalog });
    const response = await GET(request("NV"));
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload).toMatchObject({
      status: "ok", retrievedAt: catalog.retrievedAt, coverage: { eligibleCount: 3 }, matches: 2,
      results: [{ symbol: "NVDA", curated: true }, { symbol: "NVDQ", curated: false }],
    });
    expect(payload.records).toBeUndefined();
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
  it("distinguishes unavailable catalog from legitimate no-results", async () => {
    vi.mocked(getSecDiscoveryCatalog).mockResolvedValue({ status: "unavailable", reason: "No shared limiter" });
    const response = await GET(request("NV"));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ status: "unavailable", reason: "No shared limiter" });
  });
});
