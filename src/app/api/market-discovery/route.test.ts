import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDailyMarketDiscovery, type MarketDiscoveryResult } from "../../../lib/studio/market-discovery";
import { GET } from "./route";

vi.mock("../../../lib/studio/market-discovery", () => ({ getDailyMarketDiscovery: vi.fn() }));
const result = { status: "partial", sampleDate: "2026-11-28", coverage: { sampled: 40, aligned: 20, unavailable: 20 } } as MarketDiscoveryResult;
beforeEach(() => vi.mocked(getDailyMarketDiscovery).mockReset());
describe("daily market discovery API", () => {
  it("rejects all query parameters rather than letting callers change the upstream batch", async () => {
    for (const query of ["symbols=AAPL", "date=2026-01-01", "limit=500", "refresh=true", "foo=bar"]) {
      expect((await GET(new Request(`https://research.example/api/market-discovery?${query}`))).status).toBe(400);
    }
    expect(getDailyMarketDiscovery).not.toHaveBeenCalled();
  });
  it("uses the same daily screen and avoids client/proxy caching or stale refresh timestamps", async () => {
    vi.mocked(getDailyMarketDiscovery).mockResolvedValue(result);
    const response = await GET(new Request("https://research.example/api/market-discovery"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual(result);
    expect(getDailyMarketDiscovery).toHaveBeenCalledWith();
  });
  it("pages large cached results without narrowing the upstream scan", async () => {
    const rows = Array.from({length:501}, (_,i)=>({symbol:"X"+i})) as MarketDiscoveryResult["rows"];
    vi.mocked(getDailyMarketDiscovery).mockResolvedValue({...result,rows});
    const response = await GET(new Request("https://research.example/api/market-discovery?page=2"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({rows:[{symbol:"X500"}],pagination:{page:2,totalRows:501,totalPages:2}});
    expect(getDailyMarketDiscovery).toHaveBeenCalledWith();
  });
  it("distinguishes no valid comparison from partial coverage", async () => {
    vi.mocked(getDailyMarketDiscovery).mockResolvedValue({ ...result, status: "unavailable", reason: "No SPY reference" });
    const response = await GET(new Request("https://research.example/api/market-discovery"));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({status: "unavailable", reason: "No SPY reference"});
  });
});
