import { describe, expect, it } from "vitest";
import { readFundamentals, refreshFundamentals } from "./fundamentals";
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
