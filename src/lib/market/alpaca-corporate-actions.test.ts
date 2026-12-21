import { describe, it, expect, vi } from "vitest";
import { fetchAlpacaCorporateActions, normalizeAlpacaCorporateActions, getValueCorporateActions } from "./alpaca-corporate-actions";

const now = new Date("2026-11-30T18:00:00Z");
const base = { id: "e3214555-9316-4a67-a236-8527d49cefdc", symbol: "AAPL", process_date: "2026-10-11", ex_date: "2026-10-12" };
const payload = { corporate_actions: {
  cash_dividends: [{ ...base, rate: 0.25, currency: "USD", payable_date: "2026-10-15" }],
  forward_splits: [{ ...base, id: "e3214555-9316-4a67-a236-8527d49cefd1", new_rate: 4, old_rate: 1 }],
  name_changes: [{ ...base, symbol: undefined, id: "e3214555-9316-4a67-a236-8527d49cefd2", old_symbol: "OLD", new_symbol: "AAPL" }],
}, next_page_token: null };
const window = { start: "2025-11-30", end: "2026-11-30" };
const env = { RADAR_PRIVATE_SITE_ENABLED: "true", ALPACA_CORPORATE_ACTIONS_ENABLED: "true", ALPACA_API_KEY: "sample-key", ALPACA_API_SECRET: "sample-secret" };

describe("Alpaca corporate action evidence", () => {
  it("normalizes provider process and effective dates, retaining explicit units and exact identity", () => {
    const result = normalizeAlpacaCorporateActions(payload, "AAPL", window, now);
    expect(result.status).toBe("ok");
    expect(result).toMatchObject({ symbol: "AAPL", source: "Alpaca corporate actions", retrievedAt: now.toISOString(), ...window });
    expect(result.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type:"cash dividend", processDate:"2026-10-11", effectiveDate:"2026-10-12", effectiveDateKind:"ex-date", payableDate:"2026-10-15", cashRateUsd:0.25 }),
      expect.objectContaining({ type:"forward split", newRate:4, oldRate:1 }),
      expect.objectContaining({ type:"name change", effectiveDate:null, relatedSymbol:"OLD" }),
    ]));
  });
  it("does not treat a partial page or malformed identities/dates as a complete history", () => {
    expect(normalizeAlpacaCorporateActions({...payload,next_page_token:"other"}, "AAPL", window, now).status).toBe("partial");
    const response = normalizeAlpacaCorporateActions({corporate_actions:{cash_dividends:[
      {...base,symbol:"MSFT",rate:0.2,currency:"USD"},
      {...base,process_date:"2026-12-01",rate:0.2,currency:"USD"},
      {...base,ex_date:"2026-02-31",rate:0.2,currency:"USD"},
      {...base,rate:0.2,currency:"EUR"},
    ]}, next_page_token:null}, "AAPL",window,now);
    expect(response.status).toBe("partial");
    expect(response.events).toHaveLength(1);
    expect(response.events[0].cashRateUsd).toBeNull();
    expect(normalizeAlpacaCorporateActions({}, "AAPL", window, now).status).toBe("unavailable");
    expect(normalizeAlpacaCorporateActions({corporate_actions:{},next_page_token:null}, "AAPL",window,now).status).toBe("empty");
  });
  it("suppresses conflicting duplicate IDs rather than picking arbitrary terms", () => {
    const a={...base,rate:0.25,currency:"USD"};
    const result=normalizeAlpacaCorporateActions({corporate_actions:{cash_dividends:[a,{...a,rate:0.5}]},next_page_token:null},"AAPL",window,now);
    expect(result.status).toBe("partial");
    expect(result.events).toEqual([]);
  });
  it("does not call the provider when disabled or malformed", async () => {
    const fetcher = vi.fn();
    expect((await fetchAlpacaCorporateActions("AAPL",now,{...env,ALPACA_CORPORATE_ACTIONS_ENABLED:"false"},fetcher)).status).toBe("disabled");
    expect((await fetchAlpacaCorporateActions("AAPL,MSFT",now,env,fetcher)).status).toBe("unavailable");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("uses exactly one bounded market-data GET and fails closed for auth, quota or oversized payloads", async () => {
    const fetcher = vi.fn(async (url: URL, init: RequestInit) => { void url; void init; return new Response(JSON.stringify(payload),{headers:{"Content-Type":"application/json"}}); });
    expect((await fetchAlpacaCorporateActions("AAPL",now,env,fetcher as typeof fetch)).status).toBe("ok");
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0];
    expect(url.origin+url.pathname).toBe("https://data.alpaca.markets/v1/corporate-actions");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({symbols:"AAPL",...window,limit:"100",region:"us",data_quality:"complete"});
    expect(init).toMatchObject({cache:"no-store",redirect: "manual",method:"GET"});
    for(const status of [401,403,429,500]) {
      const failed = vi.fn(async()=>new Response("secret details",{status}));
      const result = await fetchAlpacaCorporateActions("AAPL",now,env,failed);
      expect(result.status).toBe("unavailable");
      expect(result.events).toEqual([]);
      expect(result.reason).not.toContain("secret details");
      expect(failed).toHaveBeenCalledTimes(1);
    }
    const huge = vi.fn(async()=>new Response("x".repeat(300000),{headers:{"Content-Type":"application/json"}}));
    expect((await fetchAlpacaCorporateActions("AAPL",now,env,huge)).status).toBe("unavailable");
  });
});

it("partitions one bounded Value lookup by symbol, shares cache, and refuses a partial page",async()=>{
  const fetcher=vi.fn(async(input:Parameters<typeof fetch>[0])=>input instanceof URL&&input.searchParams.get('region')==='us'&&!input.searchParams.has('cas_region')
    ? Response.json({...payload,corporate_actions:{forward_splits:payload.corporate_actions.forward_splits}})
    : new Response(null,{status:400}));
  const first=await getValueCorporateActions(["AAPL","MSFT","AAPL"],now,env,fetcher);
  expect(first.AAPL).toMatchObject({status:"ok",events:[{newRate:4,oldRate:1}]});
  expect(first.MSFT).toMatchObject({status:"empty",events:[]});
  expect(await getValueCorporateActions(["MSFT","AAPL"],now,env,fetcher)).toEqual(first);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const partial=vi.fn(async()=>Response.json({...payload,next_page_token:"more"}));
  expect(await getValueCorporateActions(["AAPL"],new Date(now.valueOf()+86_400_000),env,partial)).toMatchObject({
    AAPL:{status:"unavailable",diagnostic:"incomplete",events:[]},
  });
});

it("distinguishes opt-in, provider access and rate-limit failures without exposing provider bodies",async()=>{
  const off=vi.fn(async()=>new Response("not called"));
  expect(await getValueCorporateActions(["AAPL"],new Date(now.valueOf()+3*86_400_000),{...env,ALPACA_CORPORATE_ACTIONS_ENABLED:"false"},off))
    .toMatchObject({AAPL:{status:"disabled",diagnostic:"disabled",events:[]}});
  expect(off).not.toHaveBeenCalled();
  for(const [i, status, diagnostic] of [[4,403,"denied"],[5,429,"limited"]] as const){
    const fetcher=vi.fn(async()=>new Response("private provider detail",{status}));
    const result=await getValueCorporateActions(["AAPL"],new Date(now.valueOf()+i*86_400_000),env,fetcher);
    expect(result).toMatchObject({AAPL:{status:"unavailable",diagnostic,events:[]}});
    expect(JSON.stringify(result)).not.toContain("private provider detail");
    expect(fetcher).toHaveBeenCalledTimes(1);
  }
});
