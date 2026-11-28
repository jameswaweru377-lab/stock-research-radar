import { describe, expect, it, vi } from "vitest";
import { assertSecUserAgent, createSecClient } from "./client";
import { extractFinancialFacts, findSecTicker, normalizeCik, normalizeRecentFilings } from "./normalize";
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
