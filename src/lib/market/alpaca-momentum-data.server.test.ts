import { describe, expect, it, vi } from "vitest";
import { getAlpacaLatestMomentumBars, getAlpacaHistoricalMomentumSessions, getAlpacaRecentMomentumBars, loadAlpacaMomentumUniverse } from "./alpaca-momentum-data.server";

const env = { ALPACA_API_KEY: "test-key", ALPACA_API_SECRET: "test-secret" };
const now = new Date("2026-12-01T15:00:00.000Z");
const sessionStart = "2026-12-01T14:30:00.000Z";
const freshBar = (stamp = "2026-12-01T14:59:00Z") => ({ t: stamp, o: 10, h: 10.1, l: 9.9, c: 10.05, v: 1_000 });

describe("Alpaca Momentum Radar data adapter", () => {
  it("builds a conservative active common-equity universe", async () => {
    const assets = [
      { symbol: "AAPL", name: "Apple Inc. Common Stock", exchange: "NASDAQ", status: "active", tradable: true, class: "us_equity" },
      { symbol: "BRK.B", name: "Berkshire Hathaway Inc. Class B Common Stock", exchange: "NYSE", status: "active", tradable: true, class: "us_equity" },
      { symbol: "SLGL", name: "Sol-Gel Technologies Ltd. Ordinary Shares", exchange: "NASDAQ", status: "active", tradable: true, class: "us_equity" },
      { symbol: "SPY", name: "SPDR S&P 500 ETF Trust", exchange: "NYSEARCA", status: "active", tradable: true, class: "us_equity" },
      { symbol: "XYZW", name: "Example Corp Warrant", exchange: "NASDAQ", status: "active", tradable: true, class: "us_equity" },
      { symbol: "OTC1", name: "Example Inc. Common Stock", exchange: "OTC", status: "active", tradable: true, class: "us_equity" },
      { symbol: "HALT", name: "Example Inc. Common Stock", exchange: "NASDAQ", status: "active", tradable: false, class: "us_equity" },
    ];
    const fetcher = vi.fn(async () => new Response(JSON.stringify(assets), { status: 200 }));
    const result = await loadAlpacaMomentumUniverse({ env, fetcher });
    expect(result.status).toBe("ok");
    expect(result.symbols).toEqual(["AAPL", "BRK.B", "SLGL"]);
    expect(result.activeUsEquityAssets).toBe(assets.length);
    expect(result.candidateCount).toBe(3);
  });

  it("does not make provider calls when credentials are absent", async () => {
    const fetcher = vi.fn();
    const result = await loadAlpacaMomentumUniverse({ env: {}, fetcher });
    expect(result.status).toBe("unavailable");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("batches latest IEX bars and keeps only fresh regular-session observations", async () => {
    const symbols = ["AAPL", "SLGL", "STALE", "MISSING"];
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      expect(url.searchParams.get("feed")).toBe("iex");
      const requested = (url.searchParams.get("symbols") ?? "").split(",");
      const bars: Record<string, unknown> = {};
      if (requested.includes("AAPL")) bars.AAPL = freshBar();
      if (requested.includes("SLGL")) bars.SLGL = freshBar();
      if (requested.includes("STALE")) bars.STALE = freshBar("2026-11-30T20:00:00Z");
      return new Response(JSON.stringify({ bars }), { status: 200 });
    });
    const result = await getAlpacaLatestMomentumBars(symbols, sessionStart, { env, fetcher, clock: () => now });
    expect(result.status).toBe("ok");
    expect(Object.keys(result.freshBars).sort()).toEqual(["AAPL", "SLGL"]);
    expect(result.staleCount).toBe(1);
    expect(result.missingCount).toBe(1);
    expect(result.invalidCount).toBe(0);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("splits large symbol universes into bounded request batches", async () => {
    const symbols = Array.from({ length: 301 }, (_, index) => "T" + String(index).padStart(3, "0"));
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const requested = (url.searchParams.get("symbols") ?? "").split(",");
      const bars: Record<string, unknown> = {};
      for (const symbol of requested) bars[symbol] = freshBar();
      return new Response(JSON.stringify({ bars }), { status: 200 });
    });
    const result = await getAlpacaLatestMomentumBars(symbols, sessionStart, { env, fetcher, clock: () => now });
    expect(result.status).toBe("ok");
    expect(result.batches).toBe(2);
    expect(Object.keys(result.freshBars)).toHaveLength(301);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("fails closed when the provider rejects the IEX request", async () => {
    const fetcher = vi.fn(async () => new Response("forbidden", { status: 403 }));
    const result = await getAlpacaLatestMomentumBars(["AAPL"], sessionStart, { env, fetcher, clock: () => now });
    expect(result.status).toBe("unavailable");
    expect(result.reason).toContain("IEX");
    expect(result.freshBars).toEqual({});
  });

  it("rejects malformed or out-of-session bar data", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      bars: { AAPL: freshBar("2026-11-30T20:00:00Z"), BAD: { ...freshBar(), c: -1 } },
    }), { status: 200 }));
    const result = await getAlpacaLatestMomentumBars(["AAPL", "BAD"], sessionStart, { env, fetcher, clock: () => now });
    expect(result.staleCount).toBe(1);
    expect(result.invalidCount).toBe(1);
    expect(Object.keys(result.freshBars)).toHaveLength(0);
  });

  it("builds five complete prior-session IEX volume baselines from paginated 5-minute bars", async () => {
    const dates=["2026-11-23","2026-11-24","2026-11-25","2026-11-30","2026-12-01"];
    const bars=dates.flatMap(date=>{
      const start=Date.parse(date+"T14:30:00.000Z");
      return Array.from({length:78},(_,index)=>({
        t:new Date(start+index*5*60_000).toISOString(),
        o:10,h:10.2,l:9.8,c:10.1,v:1000+index,vw:10.05,
      }));
    });
    const fetcher=vi.fn(async(input:RequestInfo|URL)=>{
      const url=new URL(String(input));
      expect(url.pathname).toBe("/v2/stocks/bars");
      expect(url.searchParams.get("timeframe")).toBe("5Min");
      expect(url.searchParams.get("feed")).toBe("iex");
      return new Response(JSON.stringify({bars:{AAPL:bars},next_page_token:null}),{status:200});
    });
    const result=await getAlpacaHistoricalMomentumSessions(["AAPL"],"2026-12-02",{env,fetcher});
    expect(result.status).toBe("ok");
    expect(result.historyBySymbol.AAPL).toHaveLength(5);
    expect(result.dailyBarsBySymbol.AAPL).toHaveLength(5);
    expect(result.returnedBars).toBe(390);
    expect(result.dailyBarsBySymbol.AAPL[0].vwap).toBeCloseTo(10.05,5);
  });

  it("loads the recent regular-session one-minute window for momentum features", async () => {
    const bars=Array.from({length:7},(_,index)=>({
      t:new Date(Date.parse("2026-12-01T14:53:00.000Z")+index*60_000).toISOString(),
      o:10,h:10.1,l:9.9,c:10.02+index/100,v:1000,vw:10.01,
    }));
    const fetcher=vi.fn(async()=>new Response(JSON.stringify({bars:{AAPL:bars},next_page_token:null}),{status:200}));
    const result=await getAlpacaRecentMomentumBars(["AAPL"],sessionStart,now,{env,fetcher});
    expect(result.status).toBe("ok");
    expect(result.barsBySymbol.AAPL).toHaveLength(7);
    expect(result.barsBySymbol.AAPL[0].timestamp).toBe(bars[0].t);
    expect(result.barsBySymbol.AAPL[6].vwap).toBe(10.01);
  });

});
