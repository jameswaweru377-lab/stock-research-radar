import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("../../../../lib/market/memory-cache", () => ({ memoryCache: (fn: unknown) => fn }));
vi.mock("@/lib/private-session", () => ({ accessCookie: "owner", privateEnabled: () => true, ownerFor: () => true }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function requestChart() {
  return GET(new Request("https://example.test/api/market/chart?symbol=BBCI", { headers: { Cookie: "owner=test" } }));
}

function stubChartFeeds(sipBars: unknown[]) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T17:00:00Z"));
  vi.stubEnv("ALPACA_API_KEY", "test");
  vi.stubEnv("ALPACA_API_SECRET", "test");
  const fetcher = vi.fn(async (input: URL) => {
    const delayed = new URL(input).searchParams.get("feed") === "sip";
    return Response.json({ bars: delayed ? sipBars : [] });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

describe("stock chart provider fallback", () => {
  it("uses verified older SIP candles when recent IEX returns an empty success", async () => {
    const fetcher = stubChartFeeds([{ t: "2026-12-04T16:30:00Z", o: 4, h: 4.15, l: 4, c: 4.1, v: 60 }]);
    const response = await requestChart();
    expect(await response.json()).toMatchObject({ status: "ok", feed: "sip+iex", bars: [{ close: 4.1 }] });
    const urls = fetcher.mock.calls.map(([url]) => new URL(url).searchParams);
    expect(urls.map(params => params.get("feed"))).toEqual(["sip", "iex"]);
    expect(urls[0].get("end")).toBe("2026-12-04T16:44:59.999Z");
  });

  it("reports unavailable when neither feed has candles", async () => {
    stubChartFeeds([]);
    const response = await requestChart();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ status: "unavailable", bars: [] });
  });
});

it("takes old minutes from SIP, recent minutes from IEX, and refuses synthetic zero-volume bars",async()=>{
 vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-12-04T17:00:00Z"));
 vi.stubEnv("ALPACA_API_KEY","test");vi.stubEnv("ALPACA_API_SECRET","test");
 const b=(t:string,c:number,v:number)=>({t,o:c,h:c,l:c,c,v});
 const fetcher=vi.fn(async (url:URL)=>Response.json({bars:url.searchParams.get("feed")==="sip"?[b("2026-12-04T16:44:00Z",12.15,400),b("2026-12-04T16:43:00Z",12.1,0)]:[b("2026-12-04T16:44:00Z",12.6,1),b("2026-12-04T16:45:00Z",12.2,2)]}));
 vi.stubGlobal("fetch",fetcher);
 const response=await requestChart();
 expect(await response.json()).toMatchObject({feed:"sip+iex",bars:[{close:12.15,volume:400},{close:12.2,volume:2}]});
 expect(fetcher).toHaveBeenCalledTimes(2);
});

it("requests only historical SIP when closed, preserving verified after-hours and the regular candle",async()=>{
 vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-12-06T12:00:00Z"));
 vi.stubEnv("ALPACA_API_KEY","test");vi.stubEnv("ALPACA_API_SECRET","test");
 const fetcher=vi.fn(async()=>Response.json({bars:[{t:"2026-12-04T20:59:00Z",o:12,h:12.15,l:12,c:12.15,v:400},{t:"2026-12-04T21:10:00Z",o:12.6,h:12.6,l:12.6,c:12.6,v:1}]}));
 vi.stubGlobal("fetch",fetcher);
 expect(await (await requestChart()).json()).toMatchObject({feed:"sip",bars:[{close:12.15,volume:400},{close:12.6,volume:1}]});
 expect(fetcher).toHaveBeenCalledTimes(1);
});
