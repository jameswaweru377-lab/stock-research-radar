import { afterEach, describe, expect, it, vi } from "vitest";
const { privateEnabled, ownerFor, readMomentumSignals, marketSessionOpen, marketSessionDate } = vi.hoisted(() => ({
  privateEnabled: vi.fn(),
  ownerFor: vi.fn(),
  readMomentumSignals: vi.fn(),
  marketSessionOpen: vi.fn(),
  marketSessionDate: vi.fn(),
}));
vi.mock("../../../lib/private-session", () => ({
  privateEnabled,
  ownerFor,
  accessCookie: "radar-access",
}));
vi.mock("../../../lib/market/momentum-store.server", () => ({ readMomentumSignals }));
vi.mock("../../../lib/studio/market-session", () => ({ marketSessionOpen, marketSessionDate }));
import { GET } from "./route";

afterEach(() => vi.resetAllMocks());

function authorize() {
  privateEnabled.mockReturnValue(true);
  ownerFor.mockResolvedValue({ id: "owner-id" });
  marketSessionOpen.mockReturnValue(false);
  marketSessionDate.mockReturnValue(null);
  readMomentumSignals.mockResolvedValue({
    status: "ready", sessionDate: "2026-11-30", signals: [{ symbol: "TEST", stage: "early-momentum", score: 72 }],
    events: [], reason: null,
  });
}

describe("private Momentum Radar read API", () => {
  it("returns persisted signal data only to the verified owner session", async () => {
    authorize();
    const request = new Request("https://radar.example/api/momentum-radar", {
      headers: { cookie: "radar-access=valid.jwt.token", origin: "https://radar.example", "sec-fetch-site": "same-origin" },
    });
    const response = await GET(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ready", signals: [{ symbol: "TEST" }], sessionDate: "2026-11-30" });
    expect(ownerFor).toHaveBeenCalledWith("valid.jwt.token");
    expect(readMomentumSignals).toHaveBeenCalledOnce();
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("does not show the previous session's signals as current-session signals", async () => {
    authorize();
    marketSessionOpen.mockReturnValue(true);
    marketSessionDate.mockReturnValue("2026-12-01");
    const response = await GET(new Request("https://radar.example/api/momentum-radar", {
      headers: { cookie: "radar-access=valid.jwt.token", origin: "https://radar.example", "sec-fetch-site": "same-origin" },
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: "ready", sessionDate: "2026-12-01", signals: [], events: [], marketOpen: true, refreshAfterSeconds: 10,
    });
  });

  it("rejects requests without the verified owner session", async () => {
    privateEnabled.mockReturnValue(true);
    ownerFor.mockResolvedValue(null);
    const response = await GET(new Request("https://radar.example/api/momentum-radar"));
    expect(response.status).toBe(401);
    expect(readMomentumSignals).not.toHaveBeenCalled();
  });

  it("rejects query parameters and cross-origin requests", async () => {
    privateEnabled.mockReturnValue(true);
    const queryResponse = await GET(new Request("https://radar.example/api/momentum-radar?limit=500"));
    expect(queryResponse.status).toBe(403);
    const originResponse = await GET(new Request("https://radar.example/api/momentum-radar", {
      headers: { origin: "https://attacker.example" },
    }));
    expect(originResponse.status).toBe(403);
    expect(readMomentumSignals).not.toHaveBeenCalled();
  });
});
