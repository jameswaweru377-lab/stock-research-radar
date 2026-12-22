import { describe, expect, it, vi } from "vitest";
import { assertSecUserAgent, createSecClient } from "./client";
import { extractFinancialFactHistory, extractFinancialFacts, findSecTicker, normalizeCik, normalizeRecentFilings } from "./normalize";
import type { SecCompanyFactsPayload, SecCompanyTickersPayload, SecSubmissionPayload } from "./types";

describe("SEC issuer mapping", () => {
  it("pads CIKs and rejects malformed identifiers", () => {
    expect(normalizeCik(320193)).toBe("0000320193");
    expect(normalizeCik(" 789019 ")).toBe("0000789019");
    expect(normalizeCik("1;DROP TABLE issuers")).toBeNull();
    expect(normalizeCik("12345678901")).toBeNull();
  });
  it("matches tickers case-insensitively and rejects query syntax", () => {
    const payload: SecCompanyTickersPayload = { "0": { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." } };
    expect(findSecTicker(payload, "aapl")?.cik_str).toBe(320193);
    expect(findSecTicker(payload, "AAPL OR 1=1")).toBeNull();
    expect(findSecTicker(payload, "MSFT")).toBeNull();
  });
});

describe("SEC XBRL normalization", () => {
  const facts: SecCompanyFactsPayload = {
    cik: 320193, entityName: "Apple Inc.",
    facts: { "us-gaap": { Revenues: { units: { USD: [
      { start: "2023-10-01", end: "2024-09-28", val: 390000, form: "10-K", filed: "2024-11-01", fy: 2024, fp: "FY", accn: "0000320193-24-000001" },
      { start: "2023-10-01", end: "2024-09-28", val: 391000, form: "10-K/A", filed: "2024-11-10", fy: 2024, fp: "FY", accn: "0000320193-24-000002" },
      { start: "2024-09-29", end: "2025-09-27", val: 410000, form: "10-K", filed: "2025-10-30", fy: 2025, fp: "FY", accn: "0000320193-25-000001" },
      { start: "2025-09-28", end: "2025-12-27", val: 99999, form: "8-K", filed: "2026-01-20" },
      { start: "2025-09-28", end: "2025-12-27", val: Number.NaN, form: "10-Q", filed: "2026-01-20" },
    ] } } } },
  };
  it("selects the latest valid fact and preserves filing provenance", () => {
    const [revenue] = extractFinancialFacts(facts);
    expect(revenue).toMatchObject({ metric: "revenue", value: 410000, form: "10-K", end: "2025-09-27",
      filed: "2025-10-30", fiscalYear: 2025, fiscalPeriod: "FY", accession: "0000320193-25-000001", taxonomy: "us-gaap", unit: "USD" });
    expect(revenue.sourceUrl).toContain("000032019325000001");
  });
  it("uses an amended filing when it is latest for the same period", () => {
    const amended: SecCompanyFactsPayload = { ...facts, facts: { "us-gaap": { Revenues: { units: { USD: [
      { end: "2024-09-28", start: "2023-10-01", val: 390000, form: "10-K", filed: "2024-11-01" },
      { end: "2024-09-28", start: "2023-10-01", val: 391000, form: "10-K/A", filed: "2024-11-10" },
    ] } } } } };
    expect(extractFinancialFacts(amended)[0].value).toBe(391000);
  });
  it("preserves USD debt and reported outstanding shares without treating issued shares as outstanding", () => {
    const row = { end: "2026-09-30", filed: "2026-10-25", form: "10-Q" };
    const payload: SecCompanyFactsPayload = { cik: 1, entityName: "Test", facts: {
      "us-gaap": {
        DebtCurrent: { units: { USD: [{ ...row, val: 25 }] } },
        DebtNoncurrent: { units: { USD: [{ ...row, val: 75 }] } },
        CommonStockSharesOutstanding: { units: { shares: [{ ...row, val: 1000 }] } },
        CommonStockSharesIssued: { units: { shares: [{ ...row, val: 2000 }] } },
      },
      dei: { EntityCommonStockSharesOutstanding: { units: { shares: [
        { ...row, end: "2026-10-15", val: 1100 },
      ] } } },
    } };
    const byMetric = Object.fromEntries(extractFinancialFacts(payload).map(x => [x.metric, x]));
    expect(byMetric.debtCurrent).toMatchObject({ value: 25, unit: "USD" });
    expect(byMetric.debtNoncurrent).toMatchObject({ value: 75, unit: "USD" });
    expect(byMetric.sharesOutstanding).toMatchObject({ value: 1100, unit: "shares", tag: "EntityCommonStockSharesOutstanding" });
  });
  it("does not invent absent facts", () => {
    expect(extractFinancialFacts({ cik: 1, entityName: "Empty", facts: {} })).toEqual([]);
  });
});

describe("SEC submissions and HTTP client", () => {
  it("filters unsupported forms and unsafe archive paths", () => {
    const payload: SecSubmissionPayload = { cik: 320193, name: "Apple Inc.", filings: { recent: {
      form: ["10-K", "8-K", "10-Q"], filingDate: ["2025-10-30", "2025-11-01", "2026-01-30"],
      reportDate: ["2025-09-27", "2025-11-01", "2025-12-27"],
      accessionNumber: ["0000320193-25-000001", "0000320193-25-000002", "0000320193-26-000003"],
      primaryDocument: ["aapl-20250927.htm", "news.htm", "../bad.htm"],
    } } };
    const filings = normalizeRecentFilings(payload);
    expect(filings).toHaveLength(1);
    expect(filings[0].url).toContain("/000032019325000001/aapl-20250927.htm");
  });
  it("requires a descriptive contactable SEC User-Agent", () => {
    expect(() => assertSecUserAgent(undefined)).toThrow("SEC_USER_AGENT");
    expect(() => assertSecUserAgent("Research Radar/1.0 your-email@example.com")).toThrow();
    expect(assertSecUserAgent("Stock Research Radar/1.0 radar@research-lab.edu")).toContain("@");
  });
  it("sends the configured User-Agent and reports HTTP errors", async () => {
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toContain("company_tickers.json");
      expect(init?.headers).toMatchObject({ "User-Agent": "Stock Research Radar/1.0 radar@research-lab.edu" });
      return new Response(JSON.stringify({}), { status: 200 });
    });
    const client = createSecClient("Stock Research Radar/1.0 radar@research-lab.edu", fetcher);
    await client.getTickers();
    expect(fetcher).toHaveBeenCalledOnce();
    const failing = createSecClient("Stock Research Radar/1.0 radar@research-lab.edu",
      async () => new Response("unavailable", { status: 503 }));
    await expect(failing.getTickers()).rejects.toThrow("503");
  });
});

describe("expanded reported accounting facts", () => {
  it("preserves actual per-share, weighted-share, expense and cash-flow units separately", () => {
    const row = { start: "2025-01-01", end: "2025-12-31", form: "10-K", filed: "2026-02-01", accn: "0000000001-26-000001" };
    const duration = (unit: string, val: number) => ({ units: { [unit]: [{ ...row, val }] } });
    const instant = (val: number) => ({ units: { USD: [{ end: row.end, form: row.form, filed: row.filed, val }] } });
    const payload: SecCompanyFactsPayload = { cik: 1, entityName: "Test issuer", facts: { "us-gaap": {
      EarningsPerShareBasic: duration("USD/shares", 2),
      EarningsPerShareDiluted: duration("USD/shares", 1.75),
      WeightedAverageNumberOfSharesOutstandingBasic: duration("shares", 100),
      WeightedAverageNumberOfDilutedSharesOutstanding: duration("shares", 114),
      ResearchAndDevelopmentExpense: duration("USD", 12),
      ShareBasedCompensation: duration("USD", 7),
      PaymentsOfDividends: duration("USD", 11),
      PaymentsForRepurchaseOfCommonStock: duration("USD", 5),
      ProceedsFromIssuanceOfCommonStock: duration("USD", 3),
      NetCashProvidedByUsedInInvestingActivities: duration("USD", -4),
      NetCashProvidedByUsedInFinancingActivities: duration("USD", -2),
      InventoryNet: instant(30),
      AccountsReceivableNetCurrent: instant(35),
    } } };
    const facts = Object.fromEntries(extractFinancialFacts(payload).map(x => [x.metric, x]));
    expect(facts).toMatchObject({
      basicEps: {value: 2, unit: "USD/shares"}, dilutedEps: {value: 1.75, unit: "USD/shares"},
      weightedBasicShares: {value: 100, unit: "shares"}, weightedDilutedShares: {value: 114, unit: "shares"},
      researchAndDevelopment: {value:12}, stockBasedCompensation: {value:7}, dividendsPaid: {value:11},
      commonStockRepurchases: {value:5}, commonStockIssuanceProceeds: {value:3}, investingCashFlow: {value:-4},
      financingCashFlow: {value:-2}, inventory: {value:30,start:null}, accountsReceivable: {value:35,start:null},
    });
    expect(facts.sharesOutstanding).toBeUndefined();
  });
  it("rejects wrong units, malformed and future dates, conflicts and arbitrary taxonomies", () => {
    const row = {start:"2025-01-01",end:"2025-12-31",form:"10-K",filed:"2026-02-01",val:2};
    const payload:SecCompanyFactsPayload = {cik:1,entityName:"Test",facts:{
      "us-gaap":{
        EarningsPerShareBasic:{units:{"USD":[row]}},
        EarningsPerShareDiluted:{units:{"USD/shares":[row,{...row,val:4}]}},
        ResearchAndDevelopmentExpense:{units:{USD:[{...row,val:-1},{...row,start:"2026-01-01"},{...row,end:"2025-02-30"},{...row,filed:"2999-01-01"},{...row,filed:"2025-01-01"},{...row,accn:"../forged.htm"}]}},
        InventoryNet:{units:{USD:[{...row,start:"invalid"}]}},
      },
      bogus:{ShareBasedCompensation:{units:{USD:[row]}}},
    }};
    expect(extractFinancialFacts(payload)).toEqual([]);
  });
  it("does not fall back to another filing type when newest comparable observations disagree", () => {
    const row = {start:"2025-01-01",end:"2025-12-31",form:"10-K",filed:"2026-02-01",val:2};
    const payload:SecCompanyFactsPayload = {cik:1,entityName:"Test",facts:{"us-gaap":{
      EarningsPerShareDiluted:{units:{"USD/shares":[row,{...row,form:"10-Q",filed:"2026-05-01",val:3},{...row,form:"10-Q",filed:"2026-05-01",val:4}]}},
    }}};
    expect(extractFinancialFacts(payload)).toEqual([]);
  });
  it("retains validated foreign currency data without relabeling it USD", () => {
    const row = {start:"2025-01-01",end:"2025-12-31",form:"20-F",filed:"2026-02-01",val:2};
    const payload:SecCompanyFactsPayload={cik:1,entityName:"Test",facts:{"us-gaap":{
      EarningsPerShareBasic:{units:{"EUR/shares":[row],"EUR":[row]}},
      ResearchAndDevelopmentExpense:{units:{EUR:[row],widgets:[row]}},
    }}};
    expect(extractFinancialFacts(payload)).toEqual(expect.arrayContaining([
      expect.objectContaining({metric:"basicEps",unit:"EUR/shares"}),
      expect.objectContaining({metric:"researchAndDevelopment",unit:"EUR"}),
    ]));
  });
});

describe("capital spending filed under another name", () => {
  it("reads productive assets only for periods without property and equipment, never as a conflict", () => {
    const row = (start: string, end: string, val: number, filed: string) => ({ start, end, val, form: "10-K", filed, accn: "0001045810-" + filed.slice(2, 4) + "-000001" });
    const payload: SecCompanyFactsPayload = { cik: 1045810, entityName: "NVIDIA", facts: { "us-gaap": {
      PaymentsToAcquireProductiveAssets: { units: { USD: [row("2025-01-27", "2026-01-25", 6042, "2026-02-25"), row("2024-01-29", "2025-01-26", 3236, "2025-02-26")] } },
      PaymentsToAcquirePropertyPlantAndEquipment: { units: { USD: [row("2024-01-29", "2025-01-26", 3000, "2025-02-26")] } },
    } } };
    const capex = extractFinancialFactHistory(payload, 20, new Date("2026-12-20T00:00:00Z")).capitalExpenditures;
    expect(capex.map(f => [f.end, f.tag, f.value])).toEqual([
      ["2026-01-25", "PaymentsToAcquireProductiveAssets", 6042],
      ["2025-01-26", "PaymentsToAcquirePropertyPlantAndEquipment", 3000],
    ]);
  });
});
