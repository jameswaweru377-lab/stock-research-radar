import { describe, expect, it, vi } from "vitest";
import { readFundamentals, refreshFundamentals } from "./fundamentals";
import {buildPortfolioEvidence} from "./portfolio-snowflake";
import {portfolioSnowflake} from "../../src/lib/portfolio-snowflake";
import type {SnapshotMeta,SnapshotSymbolRow} from "../../src/lib/market/listing-snapshot";
import type { SnapshotBucket } from "./store";

let etags = 0; // unique across buckets: readFundamentals keeps one parsed file per etag
function bucket() {
  const store = new Map<string, { bytes: Uint8Array; meta: Record<string, string>; etag: string }>();
  let puts = 0;
  const b: SnapshotBucket = {
    async head(k) { const o = store.get(k); return o ? { etag: o.etag, size: o.bytes.length, customMetadata: o.meta } : null; },
    async get(k, o) { const v = store.get(k); if (!v || v.etag !== o.onlyIf.etagMatches) return null; return { etag: v.etag, size: v.bytes.length, arrayBuffer: async () => v.bytes.slice().buffer }; },
    async put(k, bytes, o) { puts++; const v = { bytes, meta: o.customMetadata, etag: "e" + ++etags }; store.set(k, v); return { etag: v.etag, size: bytes.length }; },
  };
  return { b, puts: () => puts };
}
const tickers = Object.fromEntries(Array.from({ length: 1200 }, (_, i) => [String(i), { cik_str: i + 1, ticker: "T" + i }]));
const frame = { data: Array.from({ length: 2000 }, (_, i) => ({ cik: i + 1, val: 100 + i })) };
const okFetch = (async (url: string) => Response.json(url.endsWith("company_tickers.json") ? tickers : frame)) as typeof fetch;

describe("weekly SEC fundamentals file", () => {
  it("needs a contactable SEC User-Agent", async () => {
    const { b, puts } = bucket();
    expect(await refreshFundamentals({}, b, new Date(), okFetch, async () => {})).toBeNull();
    expect(puts()).toBe(0);
  });
  it("stores one file, reads it back and waits a week before refreshing", async () => {
    const { b, puts } = bucket(), env = { SEC_USER_AGENT: "Radar admin@example.com" };
    const now = new Date("2026-12-11T00:00:00Z");
    expect(await refreshFundamentals(env, b, now, okFetch, async () => {})).toEqual({ fiscalYear: "CY2025", companies: 1200, heldBack: 0 });
    const file = await readFundamentals(b);
    expect(file?.byTicker.T0).toMatchObject({ revenue: 100, netIncome: 100 });
    expect(await refreshFundamentals(env, b, new Date("2026-12-15T00:00:00Z"), okFetch, async () => {})).toBeNull();
    expect(puts()).toBe(1);
  });
  it("refreshes a recent file once when it was written before dividends and quarters existed", async () => {
    const { b, puts } = bucket(), env = { SEC_USER_AGENT: "Radar admin@example.com" };
    await b.put("fundamentals/sec-frames-v1.json", new TextEncoder().encode("{}"), { customMetadata: { fetchedAt: "2026-12-10T00:00:00Z", fiscalYear: "CY2025" }, onlyIf: { etagDoesNotMatch: "*" } });
    expect(await refreshFundamentals(env, b, new Date("2026-12-11T00:00:00Z"), okFetch, async () => {})).toMatchObject({ companies: 1200 });
    expect((await readFundamentals(b))?.quarter).toBe("CY2026Q3");
    expect(await refreshFundamentals(env, b, new Date("2026-12-12T00:00:00Z"), okFetch, async () => {})).toBeNull();
    expect(puts()).toBe(2);
  });
});

describe("weekly phase changes file", () => {
  it("compares the new file with last week's and serves the result", async () => {
    const { readPhaseChanges } = await import("./fundamentals");
    const { b } = bucket(), env = { SEC_USER_AGENT: "Radar admin@example.com" };
    expect(await refreshFundamentals(env, b, new Date("2026-12-04T00:00:00Z"), okFetch, async () => {})).toMatchObject({ companies: 1200 });
    expect(await readPhaseChanges(b)).toBeNull();
    expect(await refreshFundamentals(env, b, new Date("2026-12-11T00:00:00Z"), okFetch, async () => {})).toMatchObject({ companies: 1200 });
    const changes = await readPhaseChanges(b);
    expect(changes).toMatchObject({ version: 1, previousFetchedAt: expect.stringContaining("2026-12-04"), changes: [] });
  });
});

describe("SEC issuer-identity cache upgrade",()=>{
 const key="fundamentals/sec-frames-v1.json";
 const now=new Date("2026-12-21T00:00:00Z"),session="2026-12-18";
 const env={SEC_USER_AGENT:"Radar test@example.com"};
 const meta={session,generatedAt:"2026-12-18T22:00:00Z"} as SnapshotMeta;
 const makeListing=(i:number,close:number):SnapshotSymbolRow=>({symbol:"T"+i,cik:String(i+1).padStart(10,"0"),name:"Synthetic "+i,exchange:"Nasdaq",industry:{sic:"3572",description:"Fixture"},session:{date:session,close,change:0,volume:100,relativeVolume:null}});
 const publicRows=[makeListing(0,10),makeListing(1,20),makeListing(2,30),makeListing(3,40),makeListing(4,50),makeListing(6,60)];
 const portfolio=[
  {account:"Demo",label:"T0",shares:"1",valueCents:700},
  {account:"Demo",label:"Unverified example instrument",shares:"1",valueCents:300},
 ];
 const peers=new Map([["3572",publicRows]]);
 const fixture=async(schema="4")=>{
  const {b,puts}=bucket(), fetchedAt="2026-12-20T17:00:36.000Z";
  const legacy={version:1,fetchedAt,fiscalYear:"CY2025",balanceSheet:"CY2025Q4I",source:"fixture",
   byTicker:{T0:{revenue:100,revenuePrior:100,netIncome:100,operatingCashFlow:100,capex:100,dilutedShares:100,assets:100,liabilities:100,equity:100,currentAssets:100,currentLiabilities:100}}};
  await b.put(key,new TextEncoder().encode(JSON.stringify(legacy)),{customMetadata:{schema,fetchedAt},onlyIf:{etagDoesNotMatch:"*"}});
  return {b,puts};
 };
 it("rebuilds a fresh schema-4 snapshot once from SEC, resolves all four real axes and excludes an unverified holding",async()=>{
  const {b,puts}=await fixture();
  const cached=await readFundamentals(b);
  const old=buildPortfolioEvidence(meta,[publicRows[0]],peers,cached,now.valueOf());
  expect(old.reasons?.T0?.growth).toBe("cache-issuer-missing");
  const fetcher=vi.fn(okFetch),wait=vi.fn(async(ms:number)=>{ if(ms!==150)throw Error("Unexpected SEC throttle"); }),ai={run:vi.fn(async()=>({}))};
  expect(await refreshFundamentals(env,b,now,fetcher,wait,ai)).toMatchObject({companies:1200});
  const updated=await readFundamentals(b);
  expect(updated?.byTicker.T0.cik).toBe("0000000001");
  const current=buildPortfolioEvidence(meta,[publicRows[0],{...makeListing(5,80),symbol:"FAKE",cik:undefined}],peers,updated,now.valueOf());
  const measured=portfolioSnowflake(portfolio,current.issuers);
  expect((["value","growth","profitability","health"] as const).map(k=>measured.axes[k])).toEqual(
   Array.from({length:4},()=>expect.objectContaining({coverage:.7,score:expect.any(Number)})));
  expect(current.issuers).not.toHaveProperty("FAKE");
  expect(Object.keys(current.issuers)).toEqual(["T0"]);
  expect(puts()).toBe(2);
  expect(wait.mock.calls.every(args=>args[0]===150)).toBe(true);
  expect(fetcher.mock.calls.length).toBeLessThan(64);
  expect(ai.run).not.toHaveBeenCalled();
  expect(await b.head("fundamentals/phase-changes-v1.json")).toBeNull();
  const requestCount=fetcher.mock.calls.length;
  expect(await refreshFundamentals(env,b,new Date("2026-12-21T00:15:00Z"),fetcher,wait,ai)).toBeNull();
  expect(fetcher.mock.calls.length).toBe(requestCount);
 });
 it("repairs a snapshot marked current whose rows lack valid IDs instead of trusting metadata",async()=>{
  const {b}=await fixture("9"),fetcher=vi.fn(okFetch);
  expect(await refreshFundamentals(env,b,now,fetcher,async()=>{})).toMatchObject({companies:1200});
  expect((await readFundamentals(b))?.byTicker.T0.cik).toBe("0000000001");
 });

 it("leaves the prior snapshot readable when the conditional publish loses",async()=>{
  const {b}=await fixture();
  vi.spyOn(b,"put").mockResolvedValueOnce(null);
  expect(await refreshFundamentals(env,b,now,okFetch,async()=>{})).toBeNull();
  expect((await readFundamentals(b))?.byTicker.T0.cik).toBeUndefined();
  expect(await b.head("fundamentals/phase-changes-v1.json")).toBeNull();
 });
});
