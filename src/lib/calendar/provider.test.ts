import { describe, expect, it, vi } from "vitest";
import { fetchEarningsCalendar, createDailyCalendarService, CALENDAR_RETRY_MS } from "./provider";
vi.mock("server-only", () => ({}));

const now = new Date("2026-11-29T15:00:00Z");
const env = { RADAR_EARNINGS_CALENDAR_ENABLED: "true", ALPHA_VANTAGE_API_KEY: "test_authorized_key" };
const payload = "symbol,name,reportDate,fiscalDateEnding,estimate,currency\nANF,Example Issuer,2026-12-02,2026-10-31,1.23,USD\n";
const success = () => new Response(payload, { headers: { "content-type": "text/csv" } });

describe("optional earnings provider", () => {
  it("makes no calls without explicit authorization and existing key", async () => {
    const fetcher = vi.fn(async () => success());
    for (const config of [{}, { ...env, RADAR_EARNINGS_CALENDAR_ENABLED: "false" }, { ...env, ALPHA_VANTAGE_API_KEY: "" }, { ...env, ALPHA_VANTAGE_API_KEY: "bad?secret" }]) {
      expect((await fetchEarningsCalendar(config, fetcher, now)).status).toBe("unavailable");
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("uses one fixed HTTPS provider URL, no retry or framework fetch cache, never exposes key", async () => {
    const fetcher = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => success());
    const result = await fetchEarningsCalendar(env, fetcher, now);
    expect(result.status).toBe("ok");
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [raw, init] = fetcher.mock.calls[0];
    const url = new URL(raw);
    expect(url.origin + url.pathname).toBe("https://www.alphavantage.co/query");
    expect(Object.fromEntries(url.searchParams)).toEqual({ function: "EARNINGS_CALENDAR", horizon: "3month", apikey: env.ALPHA_VANTAGE_API_KEY });
    expect(init).toMatchObject({ cache: "no-store", redirect: "manual" });
    expect(JSON.stringify(result)).not.toContain(env.ALPHA_VANTAGE_API_KEY);
  });

  it("returns a generic unavailable state for rate limits, HTML/JSON, oversize or transport failures", async () => {
    const responses = [
      () => new Response('{"Information":"limit"}', { headers: { "content-type": "application/json" } }),
      () => new Response("rate limit", { status: 429 }),
      () => new Response("<html>oops</html>", { headers: { "content-type": "text/html" } }),
      () => new Response(payload.replace("Example Issuer", env.ALPHA_VANTAGE_API_KEY), { headers: { "content-type": "text/csv" } }),
      () => new Response(payload, { headers: { "content-length": "99999999", "content-type": "text/csv" } }),
      () => new Response("x".repeat(2 * 1024 * 1024 + 1), { headers: { "content-type": "text/csv" } }),
      () => { throw Error("transport includes " + env.ALPHA_VANTAGE_API_KEY); },
    ];
    for (const response of responses) {
      const result = await fetchEarningsCalendar(env, vi.fn(async () => response()), now);
      expect(result.status).toBe("unavailable");
      expect(result.rows).toEqual([]);
      expect(JSON.stringify(result)).not.toContain(env.ALPHA_VANTAGE_API_KEY);
    }
  });

  it("coalesces concurrent requests and cools down temporary failures before recovery", async () => {
    const load = vi.fn(async (day: string) => {
      expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      return fetchEarningsCalendar(env, vi.fn(async () => new Response("rate limit", { status: 429 })), now);
    });
    const service = createDailyCalendarService(load);
    const [first, second] = await Promise.all([service(now), service(now)]);
    expect(first).toEqual(second);
    expect((await service(now)).status).toBe("unavailable");
    expect(load).toHaveBeenCalledTimes(1);
    await service(new Date(now.getTime()+CALENDAR_RETRY_MS-1));
    expect(load).toHaveBeenCalledTimes(1);
    load.mockResolvedValueOnce(await fetchEarningsCalendar(env,vi.fn(async()=>success()),now));
    expect((await service(new Date(now.getTime()+CALENDAR_RETRY_MS))).status).toBe("ok");
    await service(new Date(now.getTime()+CALENDAR_RETRY_MS*2));
    expect(load).toHaveBeenCalledTimes(2);
    await service(new Date("2026-11-30T15:00:00Z"));
    expect(load).toHaveBeenCalledTimes(3);
  });
});

it("includes server-selected daily discovery candidates without additional provider calls",async()=>{
 const fetcher=vi.fn(async()=>new Response(payload+"NEWCO,Discovered issuer,2026-12-02,2026-10-31,1.23,USD\nOTHER,Untracked issuer,2026-12-02,2026-10-31,1.23,USD\n",{headers:{"content-type":"text/csv"}}));
 const result=await fetchEarningsCalendar(env,fetcher,now,["NEWCO"]);
 expect(result.rows.map(r=>r.symbol).sort()).toEqual(["ANF","NEWCO"]);
 expect(result.coverage?.researchRows).toBe(2);
 expect(fetcher).toHaveBeenCalledOnce();
});
