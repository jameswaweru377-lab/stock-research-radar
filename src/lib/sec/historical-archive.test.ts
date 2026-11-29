import { describe, expect, it } from "vitest";
import { latestSecArchiveRows } from "./historical-archive";

const cik = "0000320193";
const accession = "0000320193-26-000010";
const old = "0000320193-26-000009";
const now = new Date("2026-11-29T15:00:00Z");
const submissions = { cik, name: "Apple", filings: { recent: {
  accessionNumber: [old, accession, "0000320193-26-000011"],
  form: ["10-Q", "10-K", "10-Q"],
  acceptanceDateTime: ["2026-08-01T12:00:00Z", "2026-11-01T16:30:00-04:00", "2026-12-01T12:00:00Z"],
} } };

describe("SEC recurring archive", () => {
  it("preserves the acceptance timestamp and excludes conflicting and unrelated facts", () => {
    const row = { end: "2026-09-30", accn: accession, form: "10-K", val: 20 };
    const result = latestSecArchiveRows(cik, { cik: 320193, entityName: "Apple", facts: { "us-gaap": {
      Assets: { units: { USD: [row, { ...row }, { ...row, accn: old, val: 50 }] } },
      Liabilities: { units: { USD: [row, { ...row, val: 21 }] } },
      NetIncomeLoss: { units: { USD: [row] } },
    } } }, submissions, now);
    expect(result).toEqual({
      filing: { cik, accession, form: "10-K", available_at: "2026-11-01T20:30:00.000Z" },
      facts: [{ cik, accession, concept: "Assets", period_start: row.end, period_end: row.end, amount_usd: 20 }],
    });
  });

  it("does not infer a timestamp or look ahead", () => {
    const company = { cik: 320193, entityName: "Apple", facts: {} };
    expect(latestSecArchiveRows(cik, company, { ...submissions, filings: undefined }, now)).toBeUndefined();
    expect(latestSecArchiveRows(cik, company, submissions, new Date("2026-07-01"))).toBeUndefined();
  });
});
