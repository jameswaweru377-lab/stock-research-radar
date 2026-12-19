import { describe, expect, it } from "vitest";
import { companyKey, firstOffering, readProspectusHits } from "./ipo-filings";
import { withSecIpos, type IpoItem } from "../market/ipo-list";

const hit = (cik: string, display: string, filed: string, n = 1) => ({ _source: { ciks: [cik], display_names: [display], file_date: filed, adsh: "0001493152-26-05715" + n } });
const subs = (forms: [string, string][], tickers = ["LIS"], exchanges = ["Nasdaq"]) => ({ cik: 1, name: "x", tickers, exchanges, filings: { recent: { form: forms.map(f => f[0]), filingDate: forms.map(f => f[1]) } } });

describe("SEC IPO filings", () => {
  it("reads names and tickers from full-text search hits and drops bad shapes", () => {
    const hits = readProspectusHits({ hits: { hits: [hit("0001973276", "LIS Technologies Inc  (LIS)  (CIK 0001973276)", "2026-12-17"), hit("0002160422", "Kartoon Studios Acquisition Corp  (KACQ)  (CIK 0002160422)", "2026-12-16", 2), { _source: { ciks: ["bad"] } }] } });
    expect(hits.map(h => [h.name, h.symbol])).toEqual([["LIS Technologies Inc", "LIS"], ["Kartoon Studios Acquisition Corp", "KACQ"]]);
    expect(readProspectusHits({ nope: 1 })).toEqual([]);
  });
  it("keeps a first offering and leaves out follow-ons by listed companies", () => {
    const [lis] = readProspectusHits({ hits: { hits: [hit("0001973276", "LIS Technologies Inc  (LIS)  (CIK 0001973276)", "2026-12-17")] } });
    const ipo = firstOffering(lis, subs([["424B4", "2026-12-17"], ["EFFECT", "2026-12-15"], ["S-1", "2026-10-01"]]));
    expect(ipo).toMatchObject({ symbol: "LIS", exchange: "Nasdaq", filed: "2026-12-17", url: "https://www.sec.gov/Archives/edgar/data/1973276/000149315226057151/" });
    // Listed earlier: a 424B4 from last year and an annual report before this one.
    expect(firstOffering(lis, subs([["424B4", "2026-12-17"], ["20-F", "2026-10-29"], ["424B4", "2025-08-28"]]))).toBeNull();
    expect(firstOffering(lis, subs([["424B4", "2026-12-17"], ["10-Q", "2026-11-10"]]))).toBeNull();
    expect(firstOffering(lis, null)).toBeNull();
  });
  it("marks a deal both feeds know as priced and adds one only the SEC knows", () => {
    const base: IpoItem = { id: "KACQU-2026-12-16", symbol: "KACQU", name: "Kartoon Studios Acquisition Corp", date: "2026-12-16", exchange: "NYSE", status: "expected", shares: 1, price: "10.00", raise: 10, spac: true, upcoming: false };
    const sec = [{ cik: "0002160422", name: "KARTOON STUDIOS ACQUISITION CORP.", symbol: "KACQ", exchange: null, filed: "2026-12-16", url: "u1" }, { cik: "0001973276", name: "LIS Technologies Inc", symbol: "LIS", exchange: "Nasdaq", filed: "2026-12-17", url: "u2" }];
    const merged = withSecIpos([base], sec);
    expect(merged.map(i => [i.symbol, i.status, i.upcoming])).toEqual([["LIS", "priced", false], ["KACQU", "priced", false]]);
    expect(base.status).toBe("expected");
    expect(companyKey("Kartoon Studios Acquisition Corp")).toBe(companyKey("KARTOON STUDIOS ACQUISITION CORP."));
  });
});
