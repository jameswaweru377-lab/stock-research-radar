import { afterEach, describe, expect, it, vi } from "vitest";
import { getPerformanceBundle, normalizeDailyBars, summarizePerformance, type DailyBar } from "./performance";

const now = new Date("2025-11-29T06:00:00Z"); // Friday US session completed.
const retrievedAt = "2025-11-29T06:00:00Z";
function sampleBars(start = "2024-11-18", end = "2025-11-28"): DailyBar[] {
  const rows: DailyBar[] = [];
  for (let t = Date.parse(start); t <= Date.parse(end); t += 86400000) {
    const date = new Date(t);
    if ([0, 6].includes(date.getUTCDay())) continue;
    const close = 100 + rows.length;
    rows.push({ date: date.toISOString().slice(0, 10), open: close, high: close + 2, low: close - 2, close, volume: 100 + rows.length });
  }
  return rows;
}
const mockBar = (t: string, overrides = {}) => ({ t, o: 10, h: 12, l: 9, c: 11, v: 100, ...overrides });

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("daily IEX evidence", () => {
  it("validates dates, New York midnight, OHLC and completed weekday observations", () => {
    const rows = normalizeDailyBars([mockBar("2025-11-28T05:00:00Z")], "2025-11-01", "2025-11-28");
    expect(rows).toEqual([{ date: "2025-11-28", open: 10, high: 12, low: 9, close: 11, volume: 100 }]);
    for (const invalid of [
      [mockBar("2025-11-28T05:00:00Z"), mockBar("2025-11-28T05:00:00Z")],
      [mockBar("2025-11-29T05:00:00Z")],
      [mockBar("2025-11-23T05:00:00Z")],
      [mockBar("2025-11-28T04:00:00Z")],
      [mockBar("2025-11-28T05:00:00Z", { h: 10 })],
      [mockBar("2025-11-28T05:00:00Z", { v: -1 })],
      [mockBar("2025-11-28T05:00:00")],
      [mockBar("2025-02-30T05:00:00Z")],
    ]) expect(() => normalizeDailyBars(invalid, "2025-11-01", "2025-11-28")).toThrow();
  });

  it("calculates split-adjusted price returns against observed period boundary closes", () => {
    const rows = sampleBars();
    const result = summarizePerformance("ANF", rows, now, retrievedAt, rows.map(r => r.date));
    const last = rows.at(-1)!;
    expect(result.status).toBe("ok");
    expect(result.asOf).toBe("2025-11-28");
    expect(result.adjustmentMethod).toBe("split");
    expect(result.returns["1y"]).toBeCloseTo((last.close / rows.find(r => r.date === "2024-11-28")!.close - 1) * 100);
    expect(result.returns["1d"]).toBeCloseTo((last.close / rows.at(-2)!.close - 1) * 100);
    expect(result.returns["1m"]).toBeCloseTo((last.close / rows.find(r => r.date === "2025-10-28")!.close - 1) * 100);
    expect(result.sma20).toBeCloseTo(rows.slice(-20).reduce((sum, r) => sum + r.close, 0) / 20);
    expect(result.relativeVolume).toBeCloseTo(last.volume / (rows.slice(-21, -1).reduce((sum, r) => sum + r.volume, 0) / 20));
    expect(result.volatility).toBeGreaterThan(0);
    expect(result.technicals).toMatchObject({ status: "ok", rsi14: 100, trend: "uptrend", asOf: rows.at(-1)!.date, source: result.source });
    expect(result.technicals?.atr14).toBeCloseTo(4);
    expect(result.points.every(r => r.date <= result.asOf!)).toBe(true);
  });

  it("includes actual OHLCV and validated YTD only when chart detail is requested", () => {
    const rows = sampleBars();
    const reference = rows.map(row => row.date);
    const standard = summarizePerformance("ANF", rows, now, retrievedAt, reference);
    expect(standard.chartBars).toBeUndefined();
    const detail = summarizePerformance("ANF", rows, now, retrievedAt, reference, true);
    expect(detail.chartBars?.at(-1)).toEqual(rows.at(-1));
    expect(detail.chartBars?.length).toBe(rows.length);
    expect(detail.yearToDate).toBeCloseTo((rows.at(-1)!.close / rows.find(row => row.date === "2024-12-31")!.close - 1) * 100);
    const missing = summarizePerformance("ANF", rows.filter(row => row.date !== "2024-12-31"), now, retrievedAt, reference, true);
    expect(missing.yearToDate).toBeNull();
  });

  it("leaves short history, a missing boundary and incomplete technical windows missing instead of filling them", () => {
    const reference = sampleBars();
    const rows = sampleBars("2025-11-05").filter(r => r.date !== "2025-11-27");
    const result = summarizePerformance("ANF", rows, now, retrievedAt, reference.map(r => r.date));
    expect(result.status).toBe("partial");
    expect(result.returns["1y"]).toBeNull();
    expect(result.returns["1d"]).toBeNull();
    expect(result.sma20).toBeNull();
    expect(result.relativeVolume).toBeNull();
    expect(result.technicals).toMatchObject({ status: "unavailable", observations: 1, rsi14: null });
  });

  it("never treats missing latest session as current or absent prices as zero", () => {
    const reference = sampleBars();
    const rows = reference.slice(0, -1);
    const result = summarizePerformance("ANF", rows, now, retrievedAt, reference.map(r => r.date));
    expect(result.status).toBe("stale");
    expect(result.asOf).toBe("2025-11-27");
    expect(result.technicals?.status).toBe("stale");
    const empty = summarizePerformance("ANF", [], now, retrievedAt);
    expect(empty.status).toBe("unavailable");
    expect(empty.latestClose).toBeNull();
    expect(empty.returns["1y"]).toBeNull();
  });
});

describe("bounded performance request", () => {
  function config() {
    vi.stubEnv("ALPACA_API_KEY", "mock-key");
    vi.stubEnv("ALPACA_API_SECRET", "mock-secret");
    vi.stubEnv("ALPACA_HISTORY_ENABLED", "true");
  }
  it("uses one read-only IEX split-adjusted request for curated symbols, and caches actual evidence", async () => {
    config();
    const fake = vi.fn<typeof fetch>(async () => Response.json({ bars: { ANF: [mockBar("2025-11-27T05:00:00Z"), mockBar("2025-11-28T05:00:00Z")], SPY: [mockBar("2025-11-27T05:00:00Z"), mockBar("2025-11-28T05:00:00Z")] }, next_page_token: null }));
    vi.stubGlobal("fetch", fake);
    const first = await getPerformanceBundle(["ANF"], now);
    const second = await getPerformanceBundle(["ANF"], new Date(now.getTime() + 60000));
    expect(fake).toHaveBeenCalledTimes(1);
    const url = new URL(String(fake.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe("https://data.alpaca.markets/v2/stocks/bars");
    expect(url.searchParams.get("symbols")).toBe("ANF,SPY");
    expect(url.searchParams.get("feed")).toBe("iex");
    expect(url.searchParams.get("adjustment")).toBe("split");
    expect(url.searchParams.get("end")).toBe("2025-11-28T23:59:59Z");
    expect(first.ANF.asOf).toBe("2025-11-28");
    expect(first.ANF.retrievedAt).toBe(second.ANF.retrievedAt);
    expect(first.ANF.returns["1d"]).toBe(0);
  });
  it("rejects incomplete pagination and never exposes credentials or transport error details", async () => {
    config();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ next_page_token: "more", bars: { EPAM: [mockBar("2025-11-28T05:00:00Z")] } })));
    const result = await getPerformanceBundle(["EPAM"], now);
    expect(result.EPAM.status).toBe("unavailable");
    expect(result.EPAM.returns["1y"]).toBeNull();
    expect(result.EPAM.reason).toMatch(/partial/i);
  });
  it("retains valid series even when another symbol fails data-quality checks", async () => {
    config();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      bars: { BBIO: [mockBar("2025-11-28T05:00:00Z", { c: NaN })], CHKP: [mockBar("2025-11-28T05:00:00Z")], SPY: [mockBar("2025-11-28T05:00:00Z")] },
    })));
    const result = await getPerformanceBundle(["BBIO", "CHKP"], now);
    expect(result.BBIO.status).toBe("unavailable");
    expect(result.BBIO.reason).toMatch(/invalid/i);
    expect(result.CHKP.status).toBe("partial");
    expect(result.CHKP.latestClose).toBe(11);
  });
  it("backs off briefly after upstream failures without retaining unverified results", async () => {
    config();
    const fake = vi.fn(async () => { throw Error("mock-secret should never leak"); });
    vi.stubGlobal("fetch", fake);
    const a = await getPerformanceBundle(["SN"], now);
    const b = await getPerformanceBundle(["SN"], now);
    expect(fake).toHaveBeenCalledTimes(1);
    expect(a.SN.status).toBe("unavailable");
    expect(b.SN.reason).not.toContain("mock-secret");
  });
  it("does not fetch when the provider is disabled or the bundle is unbounded", async () => {
    vi.stubEnv("ALPACA_HISTORY_ENABLED", "false");
    const fake = vi.fn();
    vi.stubGlobal("fetch", fake);
    expect((await getPerformanceBundle(["VNT"], now)).VNT.status).toBe("unavailable");
    expect(await getPerformanceBundle(Array.from({ length: 17 }, (_, i) => "X" + i), now)).toEqual({});
    expect(fake).not.toHaveBeenCalled();
  });
});

it("adds benchmark-aligned 2, 3 and 5 year returns without making missing history a required gate", async()=>{
 const {addLongReturn}=await import("./performance");
 const rows=sampleBars();
 const stock=summarizePerformance("ANF",rows,now,retrievedAt,rows.map(r=>r.date));
 const spy=summarizePerformance("SPY",rows,now,retrievedAt,rows.map(r=>r.date));
 const anchor=sampleBars("2023-11-20","2023-11-28");
 const base={ANF:stock,SPY:spy};
 const result=addLongReturn(base,"2y",{retrievedAt,series:{SPY:anchor,ANF:anchor},invalidSymbols:[]});
 expect(result.ANF.longReturns?.["2y"]).toMatchObject({from:"2023-11-28",to:"2025-11-28"});
 expect(result.ANF.longReturns?.["2y"]?.percent).toBeCloseTo((stock.latestClose!/anchor.at(-1)!.close-1)*100);
 const missing=addLongReturn(base,"2y",{retrievedAt,series:{SPY:anchor,ANF:[]},invalidSymbols:[]});
 expect(missing.ANF.longReturns?.["2y"]).toBeNull();
 expect(missing.ANF.status).toBe("ok");
});

it("fetches only three small cached anchor windows for the five-year extension",async()=>{
 vi.stubEnv("ALPACA_API_KEY","mock-key");vi.stubEnv("ALPACA_API_SECRET","mock-secret");vi.stubEnv("ALPACA_HISTORY_ENABLED","true");
 const ny=new Intl.DateTimeFormat("en-GB",{timeZone:"America/New_York",hour:"2-digit",hourCycle:"h23"});
 const fake=vi.fn<typeof fetch>(async input=>{
  const url=new URL(String(input)),start=url.searchParams.get("start")!.slice(0,10),end=url.searchParams.get("end")!.slice(0,10);
  const raw=sampleBars(start,end).map(r=>({t:r.date+(ny.format(new Date(r.date+"T04:00:00Z"))==="00"?"T04:00:00Z":"T05:00:00Z"),o:r.open,h:r.high,l:r.low,c:r.close,v:r.volume}));
  return Response.json({bars:{LONG:raw,SPY:raw},next_page_token:null});
 });
 vi.stubGlobal("fetch",fake);
 const first=await getPerformanceBundle(["LONG"],now);
 expect(first.LONG.status).toBe("ok");
 for(const period of ["2y","3y","5y"] as const) expect(first.LONG.longReturns?.[period]?.to).toBe("2025-11-28");
 expect(fake).toHaveBeenCalledTimes(4);
 for(const [input] of fake.mock.calls.slice(1)){
  const url=new URL(String(input));expect(Date.parse(url.searchParams.get("end")!)-Date.parse(url.searchParams.get("start")!)).toBeLessThan(8*86400000);
 }
 await getPerformanceBundle(["LONG"],new Date(now.valueOf()+60000));
 expect(fake).toHaveBeenCalledTimes(4);
});
