import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
const load = vi.hoisted(() => vi.fn());
vi.mock("../../../../lib/studio/market-discovery", () => ({ getDailyMarketDiscovery: load }));
const secret = "a".repeat(40);
const request = (authorization?: string) => new Request("https://research.example/api/studio/discovery-cron", { headers: authorization ? { authorization } : {} });
beforeEach(() => { load.mockReset(); vi.stubEnv("CRON_SECRET", secret); });
afterEach(() => vi.unstubAllEnvs());
describe("scheduled market discovery warming", () => {
  it("never accesses provider results without valid cron authorization", async () => {
    for (const auth of [undefined, "Bearer incorrect"]) expect((await GET(request(auth))).status).toBe(401);
    expect(load).not.toHaveBeenCalled();
  });
  it("provides only a bounded operational status and does not return rows", async () => {
    load.mockResolvedValue({status:"partial",sampleDate:"2026-11-29",rows:[{symbol:"PRIVATE"}],coverage:{sampled:40,aligned:37,unavailable:3}});
    const response = await GET(request(`Bearer ${secret}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({status:"partial", sampleDate:"2026-11-29", sampled:40, aligned:37, unavailable:3});
    expect(load).toHaveBeenCalledTimes(1);
  });
  it("returns a sanitized unavailable result when the shared loader fails", async () => {
    load.mockRejectedValue(new Error("do not expose vendor details"));
    const response = await GET(request(`Bearer ${secret}`));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({status:"unavailable"});
  });
});
