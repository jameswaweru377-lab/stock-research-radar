import { describe, expect, it } from "vitest";
import { normalizeOwnershipDisclosures } from "./ownership-disclosures";

const cik = "0000320193";
const now = new Date("2026-11-30T12:00:00Z");
const checkedAt = now.toISOString();
// Accession submitter may be an agent or a reporting owner, not the subject issuer.
const accession = (n: number) => "0001193125-26-" + String(n).padStart(6, "0");
type Row = { form: string; filed?: string; report?: string; accession?: string; accepted?: string; };
const submissions = (rows: Row[]) => ({
  cik: 320193, filings: { recent: {
    form: rows.map(r => r.form),
    filingDate: rows.map(r => r.filed ?? "2026-11-20"),
    reportDate: rows.map(r => r.report ?? ""),
    accessionNumber: rows.map((r, i) => r.accession ?? accession(i + 1)),
    acceptanceDateTime: rows.map(r => r.accepted ?? ""),
    primaryDocument: rows.map(() => "../../untrusted.xml"),
  } },
});
const extract = (rows: Row[]) => normalizeOwnershipDisclosures(submissions(rows), cik, checkedAt, now);

describe("SEC ownership and issuer-disclosure filing evidence", () => {
  it("keeps initial, changed and annual ownership filings plus amendments as source-linked metadata", () => {
    const result = extract([{ form: "3" }, { form: "4", report: "2026-11-18" }, { form: "4/A" }, { form: "5" }]);
    expect(result).toMatchObject({ cik, checkedAt, status: "ok", asOf: "2026-11-20", source: "SEC EDGAR Submissions" });
    expect(result.records).toHaveLength(4);
    expect(result.records.every(row => row.kind === "insider")).toBe(true);
    expect(result.records.find(row => row.form === "4")).toMatchObject({
      filed: "2026-11-20", reportDate: "2026-11-18", accession: accession(2),
      url: "https://www.sec.gov/Archives/edgar/data/320193/000119312526000002/0001193125-26-000002-index.htm",
      scope: "associated-filing",
    });
    expect(result.records.find(row => row.form === "4/A")?.label).toMatch(/amendment/i);
    expect(result.reason).toMatch(/metadata only/i);
    expect(result.reason).toMatch(/not.*transaction/i);
    expect(result.records.every(row => !("shares" in row) && !("direction" in row) && !("value" in row))).toBe(true);
  });

  it("supports old and current 13D/G form spellings and distinguishes manager reports from ownership in this issuer", () => {
    const result = extract([{ form: "SC 13D" }, { form: "SC 13G/A" }, { form: "SCHEDULE 13D/A" }, { form: "SCHEDULE 13G" },
      { form: "13F-HR" }, { form: "13F-HR/A" }, { form: "13F-NT" }]);
    expect(result.records.filter(r => r.kind === "beneficial")).toHaveLength(4);
    const manager = result.records.filter(r => r.kind === "institutional-manager");
    expect(manager).toHaveLength(3);
    expect(manager.every(r => r.scope === "reporting-manager")).toBe(true);
    expect(manager.find(r => r.form === "13F-NT")?.label).toMatch(/notice/i);
    expect(result.reason).toMatch(/not institutional ownership in this issuer/i);
  });

  it("links proxy and annual filings for governance, risks and segments without fabricating their contents", () => {
    const result = extract([{ form: "DEF 14A" }, { form: "10-K" }, { form: "10-K/A" }, { form: "20-F" }, { form: "40-F" }, { form: "8-K" }]);
    expect(result.records.filter(r => r.kind === "proxy")).toHaveLength(1);
    expect(result.records.filter(r => r.kind === "annual-report")).toHaveLength(4);
    expect(result.records.find(r => r.form === "10-K")?.label).toMatch(/risk.*segment/i);
    expect(result.records.find(r => r.form === "DEF 14A")?.label).toMatch(/governance/i);
    expect(result.records.some(r => r.form === "8-K")).toBe(false);
  });

  it("rejects malicious accession values, invalid/future dates and post-check acceptance times", () => {
    const result = extract([
      { form: "4", accession: "https://not-sec.test/x" },
      { form: "4", filed: "2026-02-30" },
      { form: "4", filed: "2026-12-01" },
      { form: "4", filed: "2026-11-30", accepted: "2026-11-30T15:00:00Z" },
      { form: "4", filed: "2022-10-01" },
      { form: "4", report: "2026-12-01" },
      { form: "10-K", report: "2025-12-31" },
      { form: "SCHEDULE 13G", filed: "2026-11-30", accepted: "2026-11-30T10:00:00Z" },
    ]);
    expect(result.status).toBe("partial");
    expect(result.records.map(r => r.accession)).toEqual([accession(8), accession(7), accession(6)]);
    expect(result.records.find(r => r.accession === accession(6))?.reportDate).toBeNull();
    expect(result.records.find(r => r.accession === accession(7))?.reportDate).toBe("2025-12-31");
  });

  it("does not merge distinct amended filings or admit conflicted accession duplicates", () => {
    const result = extract([
      { form: "4", accession: accession(1) },
      { form: "4", accession: accession(1) },
      { form: "4", accession: accession(2), report: "2026-11-01" },
      { form: "4/A", accession: accession(2), report: "2026-11-01" },
      { form: "4/A", accession: accession(3) },
    ]);
    expect(result.status).toBe("partial");
    expect(result.records.map(r => r.accession)).toEqual([accession(3), accession(1)]);
  });

  it("fails closed for mismatched or invalid CIK, malformed required columns or impossible timestamp", () => {
    const payload = submissions([{ form: "3" }]);
    expect(normalizeOwnershipDisclosures(payload, "0000000001", checkedAt, now).status).toBe("unavailable");
    expect(normalizeOwnershipDisclosures({ ...payload, cik: 0 }, "0000000000", checkedAt, now).status).toBe("unavailable");
    expect(normalizeOwnershipDisclosures({ ...payload, filings: { recent: { form: ["4"] } } }, cik, checkedAt, now).status).toBe("unavailable");
    expect(normalizeOwnershipDisclosures(payload, cik, "2026-12-01T00:00:00Z", now).status).toBe("unavailable");
    expect(normalizeOwnershipDisclosures(payload, cik, "2026-02-30T00:00:00Z", now).status).toBe("unavailable");
    const malformed = submissions([{ form: "4" }, { form: "5" }]);
    malformed.filings.recent.accessionNumber.pop();
    expect(normalizeOwnershipDisclosures(malformed, cik, checkedAt, now).status).toBe("unavailable");
  });

  it("does not attribute optional dates after a malformed parallel column loses row alignment", () => {
    const payload = submissions([{ form: "3", report: "2026-11-18" }, { form: "4", report: "2026-11-19" }]);
    payload.filings.recent.reportDate.shift();
    const result = normalizeOwnershipDisclosures(payload, cik, checkedAt, now);
    expect(result.status).toBe("partial");
    expect(result.records.every(r => r.reportDate === null)).toBe(true);
    payload.filings.recent.acceptanceDateTime.shift();
    expect(normalizeOwnershipDisclosures(payload, cik, checkedAt, now).status).toBe("unavailable");
  });

  it("does not use the current clock to admit filings after an older check", () => {
    const rows = [{ form: "4", filed: "2026-11-28" }, { form: "4", filed: "2026-11-30" }];
    const result = normalizeOwnershipDisclosures(submissions(rows), cik, "2026-11-29T12:00:00Z", now);
    expect(result.records.map(r => r.accession)).toEqual([accession(1)]);
  });

  it("bounds output per kind so heavy insider activity cannot hide annual and proxy sources", () => {
    const result = extract([...Array.from({ length: 100 }, () => ({ form: "4" })), { form: "DEF 14A" }, { form: "10-K" }]);
    expect(result.status).toBe("partial");
    expect(result.records.filter(r => r.kind === "insider")).toHaveLength(20);
    expect(result.records.filter(r => r.kind === "proxy")).toHaveLength(1);
    expect(result.records.filter(r => r.kind === "annual-report")).toHaveLength(1);
    expect(result.reason).toMatch(/limit/i);
  });

  it("does not interpret an empty or missing filing category as proof of zero holdings", () => {
    const result = extract([{ form: "10-Q" }]);
    expect(result.records).toEqual([]);
    expect(result.asOf).toBeNull();
    expect(result.reason).toMatch(/does not establish/i);
    expect(result.reason).toMatch(/13F.*not institutional ownership/i);
  });
});
