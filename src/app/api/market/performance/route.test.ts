import { beforeEach, describe, expect, it, vi } from "vitest";
import { getPerformanceBundle } from "../../../../lib/studio/performance";
import { researchSymbols } from "../../../../lib/data/seed";
import { GET } from "./route";
import { getDiscoveredChart } from "../../../../lib/studio/daily-research.server";
vi.mock("../../../../lib/studio/daily-research.server",()=>({getDiscoveredChart:vi.fn()}));
import type { PerformanceEvidence } from "../../../../lib/studio/types";

vi.mock("../../../../lib/studio/performance", () => ({
  getPerformanceBundle: vi.fn(),
  PERFORMANCE_MAX_SYMBOLS: 16,
}));
const request = (symbols: string) => new Request("https://radar.example/api/market/performance?symbols=" + encodeURIComponent(symbols));
beforeEach(() => vi.mocked(getPerformanceBundle).mockReset());
function evidence(symbol: string, status: PerformanceEvidence["status"]): PerformanceEvidence {
  return {
    symbol, status, source: "Fixture", asOf: null, retrievedAt: null,
    adjustmentMethod: "split", reason: null, latestClose: null,
    returns: { "1d": null, "1w": null, "1m": null, "3m": null, "6m": null, "1y": null },
    points: [], sma20: null, sma50: null, sma200: null, volatility: null, relativeVolume: null,
  };
}

describe("performance API boundaries", () => {
  it("rejects unsupported, malformed and excessive symbols before accessing history", async () => {
    for (const symbols of ["", "ANF,", "ANF,BOGUS", "ANF&foo", Array(22).fill("ANF").join(",")]) {
      expect((await GET(request(symbols))).status).toBe(400);
    }
    expect(getPerformanceBundle).not.toHaveBeenCalled();
  });
  it("loads a single fixed research bundle and only returns requested symbols", async () => {
    vi.mocked(getPerformanceBundle).mockResolvedValue({
      ANF: evidence("ANF", "partial"),
      SPY: evidence("SPY", "ok"),
    });
    const response = await GET(request("anf,ANF"));
    expect(response.status).toBe(200);
    expect(getPerformanceBundle).toHaveBeenCalledWith([...researchSymbols.slice(0,13), "SPY"]);
    expect(await response.json()).toMatchObject({ status: "ok", performance: { ANF: { status: "partial" } } });
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
  it("allows detailed chart evidence for exactly one supported ticker", async () => {
    vi.mocked(getPerformanceBundle).mockResolvedValue({ ANF: { ...evidence("ANF","partial"), chartBars: [{ date:"2025-11-28",open:10,high:12,low:9,close:11,volume:100 }], yearToDate: 2 } });
    const response=await GET(new Request("https://radar.example/api/market/performance?symbols=ANF&chart=1"));
    expect(response.status).toBe(200);
    expect(getPerformanceBundle).toHaveBeenCalledWith([...researchSymbols.slice(0,13),"SPY"], expect.any(Date), true);
    expect((await response.json()).performance.ANF.chartBars).toHaveLength(1);
    expect((await GET(new Request("https://radar.example/api/market/performance?symbols=ANF,AAPL&chart=1"))).status).toBe(400);
  });
  it("returns an honest unavailable result with evidence instead of invented numbers", async () => {
    vi.mocked(getPerformanceBundle).mockResolvedValue({
      ANF: evidence("ANF", "unavailable"),
    });
    const response = await GET(request("ANF"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "unavailable", performance: { ANF: { returns: { "1y": null } } } });
  });
});

describe("rotating discovery chart",()=>{
  it("only loads an active, single-symbol discovery chart",async()=>{
    vi.mocked(getDiscoveredChart).mockResolvedValueOnce(evidence("NEW1","partial")).mockResolvedValueOnce(null);
    const req=(s:string)=>new Request("https://radar.example/api/market/performance?symbols="+s+"&chart=1");
    expect((await GET(req("NEW1"))).status).toBe(200);
    expect((await GET(req("NEW2"))).status).toBe(400);
    expect((await GET(req("NEW1,AAPL"))).status).toBe(400);
  });
});
