import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { fetchFinnhubEarnings } from "./provider";

const env = { FINNHUB_API_KEY: "test_key_12345", RADAR_PRIVATE_SITE_ENABLED: "true", RADAR_FINNHUB_ENABLED: "true" };
const now = new Date("2026-12-18T15:00:00Z");
const body = { earningsCalendar: [
  { symbol: "NVDA", date: "2027-02-25", hour: "amc", quarter: 4 },
  { symbol: "NVDA", date: "2027-02-25", hour: "amc", quarter: 4 },
  { symbol: "TINY", date: "2027-01-10", hour: "bmo", quarter: 4 },
  { symbol: "BIG", date: "2027-01-12", hour: "bmo", quarter: 4, revenueEstimate: 5e9 },
  { symbol: "bad sym", date: "2027-01-12", revenueEstimate: 9e9 },
  { symbol: "AAPL", date: "2026-12-01", hour: "bmo", quarter: 4 },
  { symbol: "AAPL", date: "2027-01-29", hour: "", quarter: 9 },
] };
const permit=async()=>true;
const fetcher = (async () => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } })) as typeof fetch;

describe("finnhub earnings calendar", () => {
  it("keeps wanted symbols inside the window, once each, with quarter and timing", async () => {
    const calendar = await fetchFinnhubEarnings(env, fetcher, now, new Set(["NVDA", "AAPL"]),permit);
    expect(calendar.rows.map(r => [r.symbol, r.reportDate, r.quarter, r.timing])).toEqual([["NVDA", "2027-02-25", 4, "after the close"], ["BIG", "2027-01-12", 4, "before the open"], ["AAPL", "2027-01-29", undefined, undefined]]);
  });
  it("is unavailable without a key or on a failed request", async () => {
    expect((await fetchFinnhubEarnings({}, fetcher, now, new Set(["NVDA"]),permit)).status).toBe("unavailable");
    expect((await fetchFinnhubEarnings(env, (async () => new Response("no", { status: 500 })) as typeof fetch, now, new Set(["NVDA"]),permit)).status).toBe("unavailable");
  });
  it("asks in bounded week slices and reports partial when some fail", async () => {
    let n = 0;
    const flaky = (async () => (++n % 2 ? new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } }) : new Response("no", { status: 500 }))) as typeof fetch;
    const calendar = await fetchFinnhubEarnings(env, flaky, now, new Set(["NVDA"]),permit);
    expect(n).toBeGreaterThan(10);
    expect(n).toBeLessThanOrEqual(18);
    expect(calendar.status).toBe("partial");
    expect(calendar.rows.map(r => r.symbol)).toEqual(["NVDA", "BIG"]);
  });
});

it("does not send a provider call without a shared permit and stops the remaining slices",async()=>{
 const fetcher=vi.fn(async()=>new Response(JSON.stringify(body)));
 const reserve=vi.fn(async()=>false);
 const calendar=await fetchFinnhubEarnings(env,fetcher,now,new Set(["NVDA"]),reserve);
 expect(calendar.status).toBe("unavailable");
 expect(calendar.reason).toContain("request limit");
 expect(fetcher).not.toHaveBeenCalled();
 expect(reserve).toHaveBeenCalledTimes(3);
});
it("reserves each request, and marks quota interruption as partial when earlier ranges succeeded",async()=>{
 let grants=0;
 const reserve=vi.fn(async()=>++grants<=3);
 const fetcher=vi.fn(async()=>new Response(JSON.stringify(body)));
 const calendar=await fetchFinnhubEarnings(env,fetcher,now,new Set(["NVDA"]),reserve);
 expect(calendar.status).toBe("partial");
 expect(fetcher).toHaveBeenCalledTimes(3);
 expect(reserve).toHaveBeenCalledTimes(6);
 expect(calendar.rows.length).toBeGreaterThan(0);
});
it("splits a capped range and bounds total requests",async()=>{
 const capped={earningsCalendar:Array.from({length:1500},()=>body.earningsCalendar[0])};
 const fetcher=vi.fn(async(url:string)=>{
   const params=new URL(url).searchParams;
   return new Response(JSON.stringify(params.get("from")==="2026-12-18"&&params.get("to")==="2026-12-24"?capped:body));
 });
 const calendar=await fetchFinnhubEarnings(env,fetcher,now,new Set(["NVDA"]),permit);
 expect(calendar.status).toBe("ok");
 expect(fetcher.mock.calls.some(([url])=>new URL(url).searchParams.get("to")==="2026-12-21")).toBe(true);
 expect(fetcher.mock.calls.length).toBeLessThanOrEqual(18);
});

it("recovers one transient date-range failure within the original request budget",async()=>{
 const calls=new Map<string,number>();
 const reserve=vi.fn(async()=>true);
 const fetcher=vi.fn(async(url:string)=>{
  const range=new URL(url).searchParams.get("from")!;
  calls.set(range,(calls.get(range)??0)+1);
  if(range==="2026-12-18"&&calls.get(range)===1)return new Response("temporary",{status:503});
  return new Response(JSON.stringify(body));
 });
 const calendar=await fetchFinnhubEarnings(env,fetcher,now,new Set(["NVDA"]),reserve);
 expect(calendar.status).toBe("ok");
 expect(calls.get("2026-12-18")).toBe(2);
 expect([...calls.values()].filter(count=>count>1)).toHaveLength(1);
 expect(reserve).toHaveBeenCalledTimes(fetcher.mock.calls.length);
 expect(fetcher.mock.calls.length).toBeLessThanOrEqual(18);
});
it("never retries an isolated authorization failure",async()=>{
 const calls=new Map<string,number>();
 const fetcher=vi.fn(async(url:string)=>{
  const range=new URL(url).searchParams.get("from")!;
  calls.set(range,(calls.get(range)??0)+1);
  if(range==="2026-12-18")return new Response("denied",{status:403});
  return new Response(JSON.stringify(body));
 });
 const calendar=await fetchFinnhubEarnings(env,fetcher,now,new Set(["NVDA"]),permit);
 expect(calendar.status).toBe("partial");
 expect([...calls.values()].every(count=>count===1)).toBe(true);
});
