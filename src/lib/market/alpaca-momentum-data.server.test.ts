import { describe, expect, it, vi } from "vitest";
import { getAlpacaLatestMomentumBars, loadAlpacaMomentumUniverse } from "./alpaca-momentum-data.server";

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
      { symbol: "ADRR", name: "Example Holdings American Depositary Receipts", exchange: "NYSE", status: "active", tradable: true, class: "us_equity" },
      { symbol: "NYAM", name: "Example Holdings Class A Common Stock", exchange: "NYSEAMERICAN", status: "active", tradable: true, class: "us_equity" },
      { symbol: "SPY", name: "SPDR S&P 500 ETF Trust", exchange: "NYSEARCA", status: "active", tradable: true, class: "us_equity" },
      { symbol: "XYZW", name: "Example Corp Warrant", exchange: "NASDAQ", status: "active", tradable: true, class: "us_equity" },
      { symbol: "OTC1", name: "Example Inc. Common Stock", exchange: "OTC", status: "active", tradable: true, class: "us_equity" },
      { symbol: "HALT", name: "Example Inc. Common Stock", exchange: "NASDAQ", status: "active", tradable: false, class: "us_equity" },
    ];
    const fetcher = vi.fn(async () => new Response(JSON.stringify(assets), { status: 200 }));
    const result = await loadAlpacaMomentumUniverse({ env, fetcher });
    expect(result.status).toBe("ok");
    expect(result.symbols).toEqual(["AAPL", "ADRR", "BRK.B", "NYAM", "SLGL"]);
    expect(result.activeUsEquityAssets).toBe(assets.length);
    expect(result.candidateCount).toBe(5);
  });

  it("includes Class A and Class B shares while excluding non-common or ambiguous class names", async () => {
    const assets = [
      ["RETO","ReTo Eco-Solutions, Inc. Class A Shares"],
      ["CLS.B","Example Holdings Class B Shares"],
      ["CLSC","Example Holdings Class C Share"],
      ["PREF","Issuer Preferred Class A Shares"],
      ["WRT","Issuer Warrants for Class A Shares"],
      ["FUND","Example ETF Class A Shares"],
      ["NOTE","Example ETN Class A Shares"],
      ["UNIT","Example Units Class A Shares"],
      ["UNC","Unspecified Issuer Class A"],
    ].map(([symbol,name])=>({symbol,name,exchange:"NASDAQ",status:"active",tradable:true,class:"us_equity"}));
    const result=await loadAlpacaMomentumUniverse({env,fetcher:vi.fn(async()=>Response.json(assets))});
    expect(result.status).toBe("ok");
    expect(result.symbols).toEqual(["CLS.B","CLSC","RETO"]);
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
});
