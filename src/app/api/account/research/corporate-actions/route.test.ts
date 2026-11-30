import { afterEach, describe, expect, it, vi } from "vitest";
const { owner, lookup, enabled, candidate, privateSite } = vi.hoisted(() => ({
  owner: vi.fn(), lookup: vi.fn(), enabled: vi.fn(), candidate: vi.fn(), privateSite: vi.fn(),
}));
vi.mock("../../../../../lib/private-session", () => ({ accessCookie: "radar-access", ownerFor: owner, privateEnabled: privateSite }));
vi.mock("../../../../../lib/market/alpaca-corporate-actions", () => ({ getAlpacaCorporateActions: lookup, corporateActionsEnabled: enabled }));
vi.mock("../../../../../lib/studio/daily-research.server", () => ({ getActiveCandidate: candidate }));
import { GET } from "./route";
const request = (symbol = "AAPL", headers: Record<string,string> = {}) => new Request("http://localhost:3000/api/account/research/corporate-actions?symbol=" + symbol, {headers:{"cookie":"radar-access=sample.token.value",...headers}});

describe("private corporate actions route",()=>{
  afterEach(()=>vi.resetAllMocks());
  it("rejects disabled private site, cross-origin, malformed and unauthenticated requests without calling the market provider",async()=>{
    privateSite.mockReturnValue(false);
    expect((await GET(request())).status).toBe(403);
    privateSite.mockReturnValue(true);
    expect((await GET(request("AAPL",{"sec-fetch-site":"cross-site"}))).status).toBe(403);
    expect((await GET(request("AAPL&symbol=MSFT"))).status).toBe(400);
    owner.mockResolvedValue(null);
    expect((await GET(request())).status).toBe(401);
    expect(lookup).not.toHaveBeenCalled();
    expect(candidate).not.toHaveBeenCalled();
  });
  it("returns a private no-store response only to the verified owner for a supported symbol",async()=>{
    privateSite.mockReturnValue(true); owner.mockResolvedValue({id:"example-owner"}); enabled.mockReturnValue(true);
    candidate.mockResolvedValue(null);
    expect((await GET(request("ZTEST"))).status).toBe(404);
    expect(lookup).not.toHaveBeenCalled();
    lookup.mockResolvedValue({ symbol:"AAPL", status:"empty", events:[] });
    const response=await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.json()).toEqual({ symbol:"AAPL", status:"empty", events:[] });
    expect(lookup).toHaveBeenCalledExactlyOnceWith("AAPL");
  });
});
