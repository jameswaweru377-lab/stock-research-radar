import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {loadOverviewHistory} from "./overview-history.server";
vi.mock("next/cache",()=>({unstable_cache:(fn:unknown)=>fn}));
const now=new Date("2026-12-06T12:00:00Z"),session="2026-12-04";
const bar=(t:string,c=100)=>({t,o:c,h:c,l:c,c,v:1000});
beforeEach(()=>{vi.stubEnv("ALPACA_API_KEY","test");vi.stubEnv("ALPACA_API_SECRET","test");});
afterEach(()=>vi.unstubAllEnvs());
it("uses only the SIP single-symbol daily endpoint, including 5Y+ history and the snapshot session",async()=>{
 const fetcher=vi.fn<typeof fetch>(async()=>Response.json({bars:[bar("2016-01-04T05:00:00Z",20),bar("2026-12-04T05:00:00Z",138.81)],next_page_token:null}));
 const value=await loadOverviewHistory("NVDA","daily",session,fetcher,now);
 expect(value).toMatchObject({feed:"sip",lastDate:session,firstDate:"2016-01-04",bars:[{timestamp:"2016-01-04T00:00:00Z"},{close:138.81}]});
 expect(fetcher).toHaveBeenCalledTimes(1);
 const url=new URL(String(fetcher.mock.calls[0][0]));expect(url.pathname).toBe("/v2/stocks/NVDA/bars");
 expect(Object.fromEntries(url.searchParams)).toMatchObject({feed:"sip",timeframe:"1Day",adjustment:"split",start:"2016-01-01T00:00:00Z",end:"2026-12-04T12:00:00Z",limit:"4000"});
 expect(fetcher.mock.calls[0][1]).toMatchObject({redirect:"manual"});
});
it("falls back to IEX minute bars when SIP is unavailable and excludes extended sessions",async()=>{
 const fetcher=vi.fn<typeof fetch>(async input=>new URL(String(input)).searchParams.get("feed")==="sip"?new Response("unavailable",{status:403}):Response.json({bars:[bar("2026-12-04T13:00:00Z"),bar("2026-12-04T15:30:00Z"),bar("2026-12-04T20:59:00Z"),bar("2026-12-04T22:00:00Z")]}));
 expect(await loadOverviewHistory("NVDA","intraday",session,fetcher,now)).toMatchObject({feed:"iex",bars:[{timestamp:"2026-12-04T15:30:00Z"},{timestamp:"2026-12-04T20:59:00Z"}]});
 expect(fetcher).toHaveBeenCalledTimes(2);
 const u=new URL(String(fetcher.mock.calls[0][0]));
 expect(u.searchParams.get("start")).toBe("2026-12-04T13:00:00Z");
 expect(u.searchParams.get("end")).toBe("2026-12-04T21:30:00.000Z");
});
it("rejects empty or partial daily history, future sessions, and provider redirects",async()=>{
 const fetcher=vi.fn<typeof fetch>(async()=>Response.json({bars:[bar("2026-12-03T05:00:00Z")]}));
 await expect(loadOverviewHistory("NVDA","daily",session,fetcher,now)).rejects.toThrow("Latest completed session");
 await expect(loadOverviewHistory("NVDA","daily","2026-12-07",fetcher,now)).rejects.toThrow("Invalid history");
 expect(fetcher).toHaveBeenCalledTimes(1);
 fetcher.mockResolvedValue(new Response(null,{status:302,headers:{location:"https://other.test"}}));
 await expect(loadOverviewHistory("NVDA","intraday",session,fetcher,now)).rejects.toThrow("redirects");
 expect(fetcher).toHaveBeenCalledTimes(2);
});
it("rejects paginated or oversized history rather than presenting a truncated range",async()=>{
 const fetcher=vi.fn<typeof fetch>(async()=>Response.json({bars:[bar("2026-12-04T05:00:00Z")],next_page_token:"next"}));
 await expect(loadOverviewHistory("NVDA","daily",session,fetcher,now)).rejects.toThrow("Incomplete or oversized");
 fetcher.mockResolvedValue(new Response("{}",{headers:{"content-length":"1000001"}}));
 await expect(loadOverviewHistory("NVDA","daily",session,fetcher,now)).rejects.toThrow("Oversized history");
});
