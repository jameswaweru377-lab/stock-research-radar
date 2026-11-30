import {describe, expect, it, vi} from "vitest";
import {addMomentumNavigation, isMomentumPage, serveMomentumAsset, serveMomentumPage} from "./momentum";

const origin = "https://stock-research-radar.jameswaweru377.workers.dev";
const accountUrl = "https://stock-research-radar.vercel.app/api/account";
const request = new Request(origin + "/momentum-radar?utm_source=chatgpt.com");
const cookies = "__Host-radar-access=fixture";

describe("Cloudflare Momentum Radar", () => {
  it("matches only the Momentum Radar page", () => {
    expect(isMomentumPage("/momentum-radar")).toBe(true);
    expect(isMomentumPage("/momentum-radar/")).toBe(true);
    expect(isMomentumPage("/market-movers")).toBe(false);
    expect(isMomentumPage("/momentum-radar/other")).toBe(false);
  });

  it("renders the scanner setup for a confirmed account", async () => {
    const upstream = vi.fn(async () => Response.json({configured:true, account:{id:"fixture"}}));
    const response = await serveMomentumPage(request, upstream, accountUrl, cookies);
    expect(upstream).toHaveBeenCalledWith(accountUrl, expect.objectContaining({
      method:"GET", redirect:"manual", cache:"no-store", headers:{Accept:"application/json", Cookie:cookies},
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const body = await response.text();
    for (const label of ["Momentum Radar", "Unusual activity", "Early momentum", "Confirmed breakout",
      "Overextended", "Momentum reversal", "Detected opportunities", "Scanner preferences", "0 verified signals"]) {
      expect(body).toContain(label);
    }
    expect(body).not.toContain("fixture");
  });

  it("redirects unauthenticated sessions and fails closed on provider errors", async () => {
    const upstream = vi.fn(async () => Response.json({configured:true, account:null}));
    const missing = await serveMomentumPage(request, upstream, accountUrl, "");
    expect(missing.headers.get("Location")).toBe(origin + "/login");
    expect(upstream).not.toHaveBeenCalled();
    expect((await serveMomentumPage(request, upstream, accountUrl, cookies)).status).toBe(307);
    const unavailable = async () => new Response(null, {status:503});
    expect((await serveMomentumPage(request, unavailable, accountUrl, cookies)).status).toBe(503);
  });

  it("serves valid browser JavaScript and leaves JSON responses alone", async () => {
    const asset = serveMomentumAsset(request, "/edge-ui/momentum.v1.js");
    expect(asset?.headers.get("Content-Type")).toContain("javascript");
    const source = await asset?.text();
    expect(() => new Function(source ?? "")).not.toThrow();
    const json = Response.json({});
    expect(addMomentumNavigation(json)).toBe(json);
  });
});
