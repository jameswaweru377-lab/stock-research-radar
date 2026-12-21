import {afterEach,expect,it,vi} from "vitest";
import {alpacaRetryDelay,AlpacaRateLimitError,fetchAlpacaMarketData} from "./alpaca-http";
const start=Date.parse("2026-12-21T15:22:00Z");
const snapshot=new URL("https://data.alpaca.markets/v2/stocks/snapshots");
const bars=new URL("https://data.alpaca.markets/v2/stocks/NVDA/bars");
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
it("honors retry seconds, HTTP date, and Alpaca epoch reset with defensive bounds",()=>{
 expect(alpacaRetryDelay(new Headers({"retry-after":"3","x-ratelimit-reset":String(start/1000+12)}),start)).toBe(12000);
 expect(alpacaRetryDelay(new Headers({"retry-after":new Date(start+7000).toUTCString()}),start)).toBe(7000);
 expect(alpacaRetryDelay(new Headers({"retry-after":"garbage","x-ratelimit-reset":"NaN"}),start)).toBe(15000);
 expect(alpacaRetryDelay(new Headers({"retry-after":"99999"}),start)).toBe(120000);
 expect(alpacaRetryDelay(new Headers({"retry-after":"0"}),start)).toBe(1000);
});
it("blocks other market-data calls for the same account until the reset, then resumes",async()=>{
 vi.useFakeTimers();vi.setSystemTime(start);
 const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
 const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("busy",{status:429,headers:{"retry-after":"10"}})).mockImplementation(async()=>Response.json({}));
 await expect(fetchAlpacaMarketData(snapshot,{},"key",fetcher)).rejects.toMatchObject({deferred:false});
 await expect(fetchAlpacaMarketData(bars,{},"key",fetcher)).rejects.toMatchObject({deferred:true});
 vi.advanceTimersByTime(9999);
 await expect(fetchAlpacaMarketData(snapshot,{},"key",fetcher)).rejects.toBeInstanceOf(AlpacaRateLimitError);
 expect(fetcher).toHaveBeenCalledTimes(1);
 expect(warn).toHaveBeenCalledExactlyOnceWith("[alpaca-rate-limit]","snapshots",10000);
 vi.advanceTimersByTime(1);
 expect((await fetchAlpacaMarketData(bars,{},"key",fetcher)).ok).toBe(true);
 expect(fetcher).toHaveBeenCalledTimes(2);
});
it("does not put a different account or non-429 failure into cooldown and fails closed on redirects",async()=>{
 vi.spyOn(console,"warn").mockImplementation(()=>{});
 const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null,{status:429})).mockResolvedValueOnce(new Response(null,{status:500})).mockResolvedValueOnce(new Response(null,{status:307,headers:{location:"https://evil.test/"}}));
 await expect(fetchAlpacaMarketData(snapshot,{},"a",fetcher)).rejects.toBeInstanceOf(AlpacaRateLimitError);
 expect((await fetchAlpacaMarketData(snapshot,{},"b",fetcher)).status).toBe(500);
 await expect(fetchAlpacaMarketData(bars,{},"b",fetcher)).rejects.toThrow("redirects");
 await expect(fetchAlpacaMarketData(new URL("https://evil.test"),{},"b",fetcher)).rejects.toThrow("origin");
 expect(fetcher).toHaveBeenCalledTimes(3);
});
