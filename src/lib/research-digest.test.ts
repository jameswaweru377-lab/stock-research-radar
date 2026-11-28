import { describe, expect, it } from "vitest";
import { researchProfiles } from "./data/seed";
import { buildResearchDigest } from "./research-digest";

const generatedAt = "2026-11-28T12:00:00.000Z";
const profiles = { status: "demo" as const, data: researchProfiles, source: "Bundled research seed", asOf: null, retrievedAt: null, adjustmentMethod: null };
const baseInput = { profiles, issuer: "EXEL", generatedAt };
const quotePayload = (quotes: Record<string, unknown>) => ({ status: "ok", source: "Alpaca IEX", feed: "IEX", retrievedAt: generatedAt, quotes });
const filing = { form: "10-Q", filed: "2026-11-02", reportDate: "2026-09-30", accession: "0000939767-26-000002", url: "https://www.sec.gov/Archives/edgar/data/939767/000093976726000002/exel.htm" };
const secPayload = (filings: unknown[], symbol = "EXEL") => ({ status: "ok", symbol, source: "SEC EDGAR Company Facts and Submissions", retrievedAt: generatedAt, filings });

describe("evidence-based research report", () => {
  it("preserves demo provenance and reports unavailable data instead of invented quotes or filings", () => {
    const report = buildResearchDigest({ ...baseInput, market: { status: "unavailable" }, sec: null });
    expect(report.profiles.status).toBe("demo");
    expect(report.generatedAt).toBe(generatedAt);
    expect(report.market.status).toBe("unavailable");
    expect(report.market.covered).toBe(0);
    expect(report.market.rows.every(row => row.price === null && row.status === "unavailable")).toBe(true);
    expect(report.filings.status).toBe("unavailable");
    expect(report.filings.rows).toEqual([]);
  });
  it("reports valid returned trades, explicit missing rows and older observations without treating them as current", () => {
    const report = buildResearchDigest({ ...baseInput, market: quotePayload({
      EXEL: { symbol: "EXEL", price: 25.5, asOf: "2026-11-28T11:55:00.000Z" },
      EPAM: { symbol: "EPAM", price: 150, asOf: "2026-11-26T18:00:00.000Z" },
      ANF: { symbol: "ANF", price: 0, asOf: generatedAt },
      SN: { symbol: "SN", price: 20, asOf: "2026-12-01T00:00:00.000Z" },
      X: { symbol: "X", price: 10, asOf: generatedAt },
    }) });
    expect(report.market.covered).toBe(2);
    expect(report.market.stale).toBe(1);
    expect(report.market.requested).toBe(11);
    expect(report.market.rows.find(row => row.symbol === "EXEL")).toMatchObject({ price: 25.5, status: "ok", asOf: "2026-11-28T11:55:00.000Z" });
    expect(report.market.rows.find(row => row.symbol === "EPAM")?.status).toBe("stale");
    expect(report.market.rows.find(row => row.symbol === "ANF")?.status).toBe("unavailable");
    expect(report.market.rows.find(row => row.symbol === "SN")?.status).toBe("unavailable");
    expect(report.market.rows.some(row => row.symbol === "X")).toBe(false);
    expect(report.market.retrievedAt).toBe(generatedAt);
  });
  it("retains only deduplicated issuer filings with valid SEC archive links and dates", () => {
    const report = buildResearchDigest({ ...baseInput, sec: secPayload([
      filing, filing, { ...filing, accession: "0000939767-26-000003", url: "https://evil.example/exel.htm" },
      { ...filing, accession: "0000939767-26-000004", filed: "2026-11-31", url: "https://www.sec.gov/Archives/edgar/data/939767/000093976726000004/exel.htm" },
    ]) });
    expect(report.filings.status).toBe("ok");
    expect(report.filings.rows).toEqual([filing]);
    expect(report.filings.retrievedAt).toBe(generatedAt);
  });
  it("rejects a response for a different issuer or an invalid source timestamp", () => {
    expect(buildResearchDigest({ ...baseInput, sec: secPayload([filing], "EPAM") }).filings.status).toBe("unavailable");
    expect(buildResearchDigest({ ...baseInput, sec: { ...secPayload([filing]), retrievedAt: "bad" } }).filings.status).toBe("unavailable");
  });
  it("does not mistake the SEC result for a filing when no valid filings were returned", () => {
    expect(buildResearchDigest({ ...baseInput, sec: secPayload([]) }).filings).toMatchObject({ status: "unavailable", rows: [] });
  });
});
