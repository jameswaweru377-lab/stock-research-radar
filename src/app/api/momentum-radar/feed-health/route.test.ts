import { afterEach, describe, expect, it, vi } from "vitest";
const { privateEnabled, ownerFor, getAlpacaFeedHealth } = vi.hoisted(() => ({
  privateEnabled: vi.fn(), ownerFor: vi.fn(), getAlpacaFeedHealth: vi.fn(),
}));
vi.mock("@/lib/private-session", () => ({ privateEnabled, ownerFor, accessCookie: "radar-access" }));
vi.mock("@/lib/market/alpaca-feed-health.server", () => ({ getAlpacaFeedHealth }));
import { GET } from "./route";
afterEach(() => vi.resetAllMocks());

describe("owner-only Alpaca feed diagnostic API", () => {
  it("returns feed status to the verified owner without exposing credentials", async () => {
    privateEnabled.mockReturnValue(true);
    ownerFor.mockResolvedValue({ id: "owner-id" });
    getAlpacaFeedHealth.mockResolvedValue({
      status: "ready", checkedAt: "2026-12-01T15:00:00.000Z",
      iex: { status: "available", latestBarAt: "2026-12-01T14:59:00.000Z", ageSeconds: 60 },
      sip: { status: "not-entitled", latestBarAt: null, ageSeconds: null },
    });
    const request = new Request("https://radar.example/api/momentum-radar/feed-health", {
      headers: { cookie: "radar-access=valid.jwt.token", origin: "https://radar.example", "sec-fetch-site": "same-origin" },
    });
    const response = await GET(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ready", iex: { status: "available" }, sip: { status: "not-entitled" } });
    expect(ownerFor).toHaveBeenCalledWith("valid.jwt.token");
    expect(getAlpacaFeedHealth).toHaveBeenCalledOnce();
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("rejects non-owner and cross-origin requests", async () => {
    privateEnabled.mockReturnValue(true);
    ownerFor.mockResolvedValue(null);
    const unauth = await GET(new Request("https://radar.example/api/momentum-radar/feed-health"));
    expect(unauth.status).toBe(401);
    const cross = await GET(new Request("https://radar.example/api/momentum-radar/feed-health", {
      headers: { origin: "https://attacker.example" },
    }));
    expect(cross.status).toBe(403);
    expect(getAlpacaFeedHealth).not.toHaveBeenCalled();
  });
});
