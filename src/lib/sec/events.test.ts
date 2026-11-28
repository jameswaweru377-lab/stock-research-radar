import { describe, expect, it } from "vitest";
import { normalizeIssuerEvents, assessShareCounts, getCuratedUpcomingEvents } from "./events";

const now = new Date("2026-11-29T12:00:00Z");
const retrievedAt = now.toISOString();
const cik = "0000320193";
const accession = (i: number) => "0000320193-26-" + String(i).padStart(6, "0");
type FilingFixture = { form?: string; filed?: string; report?: string; items?: unknown; accession?: string };
const submissions = (rows: FilingFixture[]) => ({
  cik, name: "Synthetic issuer", filings: { recent: {
    form: rows.map(row => row.form ?? "8-K"),
    filingDate: rows.map(row => row.filed ?? "2026-11-24"),
    reportDate: rows.map(row => row.report ?? "2026-11-23"),
    accessionNumber: rows.map((row, i) => row.accession ?? accession(i + 1)),
    items: rows.map(row => row.items ?? ""),
  } },
});
const share = (end: string, val: number, extra: Record<string, unknown> = {}) => ({
  end, val, filed: end, form: "10-K", accn: accession(1), ...extra,
});
const facts = (deiRows: unknown[], gaapRows: unknown[] = []) => ({ cik: 320193, facts: {
  dei: { EntityCommonStockSharesOutstanding: { units: { shares: deiRows } } },
  "us-gaap": {
    CommonStockSharesOutstanding: { units: { shares: gaapRows } },
    CommonStockSharesIssued: { units: { shares: [share("2026-11-10", 9999)] } },
    WeightedAverageNumberOfDilutedSharesOutstanding: { units: { shares: [share("2026-11-10", 8888)] } },
  },
} });

describe("official filing event evidence", () => {
  it("retains dates, codes and canonical official filing link without interpreting code as a confirmed resignation or price direction", () => {
    const result = normalizeIssuerEvents(submissions([{ items: "5.02, 2.02, 1.01, 9.01, 3.02" }]), cik, retrievedAt, now);
    expect(result.status).toBe("ok");
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({ filed: "2026-11-24", reportDate: "2026-11-23", accession: accession(1), review: true, url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/0000320193-26-000001-index.htm" });
    expect(result.events[0].topics.map(topic => topic.code)).toEqual(["5.02", "2.02", "1.01", "9.01", "3.02"]);
    expect(result.events[0].topics.find(topic => topic.code === "5.02")?.label).toMatch(/leadership.*compensation/i);
    expect(result.events[0].topics.find(topic => topic.code === "2.02")?.label).toMatch(/reported.*results/i);
    expect(JSON.stringify(result)).not.toMatch(/CEO resigned|stock will|upcoming earnings date/i);
  });
  it("distinguishes general disclosures, unknown codes, and foreign issuer reports", () => {
    const result = normalizeIssuerEvents(submissions([{ items: "7.01,8.01,9.01" }, { form: "6-K", items: "" }, { items: "9.90" }]), cik, retrievedAt, now);
    expect(result.status).toBe("partial");
    expect(result.events).toHaveLength(3);
    expect(result.events.every(event => !event.review)).toBe(true);
    expect(result.events.find(event => event.form === "6-K")?.topics).toEqual([]);
    expect(result.reason).toMatch(/unknown|item/i);
  });
  it("filters future, invalid, out-of-window and duplicate entries and flags malformed relevant rows", () => {
    const result = normalizeIssuerEvents(submissions([
      { items: "5.02", accession: accession(1), filed: "2026-11-25" },
      { items: "5.02", accession: accession(1), filed: "2026-11-25" },
      { items: "1.05", filed: "2026-12-01" },
      { items: "2.04", filed: "2026-10-32" },
      { items: "3.02", filed: "2026-11-24", accession: "../../evil" },
      { items: "2.02", filed: "2026-07-01" },
      { form: "10-K", items: "5.02" },
      { form: "8-K/A", items: "1.05", report: "2026-12-01", accession: accession(9), filed: "2026-11-26" },
    ]), cik, retrievedAt, now);
    expect(result.status).toBe("partial");
    expect(result.events.map(event => event.accession)).toEqual([accession(9), accession(1)]);
    expect(result.events[0]).toMatchObject({ form: "8-K/A", reportDate: null });
    expect(result.events[0].topics[0].label).toMatch(/cybersecurity/i);
  });
  it("rejects a mismatched issuer and malformed envelopes, and labels a validated empty window honestly", () => {
    expect(normalizeIssuerEvents(submissions([{ items: "2.02" }]), "0000000001", retrievedAt, now).status).toBe("unavailable");
    expect(normalizeIssuerEvents({ cik, filings: {} }, cik, retrievedAt, now).status).toBe("unavailable");
    const empty = normalizeIssuerEvents(submissions([{ form: "10-Q" }]), cik, retrievedAt, now);
    expect(empty.status).toBe("ok");
    expect(empty.events).toEqual([]);
    expect(empty.reason).toMatch(/does not establish/i);
  });
  it("bounds recent filing display and explicitly reports truncation", () => {
    const result = normalizeIssuerEvents(submissions(Array.from({ length: 25 }, () => ({ items: "2.03" }))), cik, retrievedAt, now);
    expect(result.status).toBe("partial");
    expect(result.events).toHaveLength(20);
    expect(result.reason).toMatch(/20|limited/i);
  });
});

describe("actual shares outstanding evidence", () => {
  it("compares same-tag actual shares at similarly spaced annual dates with no inferred dilution", () => {
    const result = assessShareCounts(facts([share("2026-10-10", 1200), share("2025-10-11", 1000)]), cik, retrievedAt, now);
    expect(result.status).toBe("ok");
    expect(result.latest).toMatchObject({ shares: 1200, asOf: "2026-10-10", tag: "EntityCommonStockSharesOutstanding" });
    expect(result.comparison).toMatchObject({ prior: { shares: 1000, asOf: "2025-10-11" }, changePercent: 20 });
    expect(result.reason).toMatch(/not.*dilution|does not.*dilution/i);
    expect(result.reason).toMatch(/split|share class/i);
  });
  it("does not mix cover-page, balance-sheet, issued or weighted-average share counts", () => {
    const result = assessShareCounts(facts([share("2026-10-10", 1200)], [share("2025-10-11", 1000)]), cik, retrievedAt, now);
    expect(result.latest?.shares).toBe(1200);
    expect(result.comparison).toBeNull();
    expect(result.status).toBe("partial");
    expect(assessShareCounts(facts([]), cik, retrievedAt, now).status).toBe("unavailable");
  });
  it("rejects invalid, future, non-instant, stale or contradictory observations", () => {
    const invalid = facts([share("2026-02-30", 100), share("2026-11-30", 200), share("2026-10-10", 20, { start: "2026-01-01" }), share("2026-10-10", 1.5), share("2026-10-10", 0), share("2025-10-10", 100)]);
    expect(assessShareCounts(invalid, cik, retrievedAt, now).status).toBe("unavailable");
    expect(assessShareCounts(facts([share("2026-10-10", 1000), share("2026-10-10", 2000)]), cik, retrievedAt, now).status).toBe("unavailable");
    expect(assessShareCounts(facts([share("2026-10-10", 1000)], [share("2026-10-10", 2000)]), cik, retrievedAt, now).status).toBe("unavailable");
  });
  it("uses the newer explicit amendment for the same tag/date and preserves its accession", () => {
    const result = assessShareCounts(facts([share("2026-10-10", 1000), share("2026-10-10", 1100, { form: "10-K/A", filed: "2026-11-01", accn: accession(2) }), share("2025-10-11", 1000)]), cik, retrievedAt, now);
    expect(result.latest).toMatchObject({ shares: 1100, accession: accession(2), form: "10-K/A" });
    expect(result.comparison?.changePercent).toBeCloseTo(10);
  });
});

describe("manually verified official upcoming schedule", () => {
  it("shows only selected primary-source confirmed future events, with time and checked date", () => {
    const nvda = getCuratedUpcomingEvents("NVDA", now);
    expect(nvda).toHaveLength(1);
    expect(nvda[0]).toMatchObject({ kind: "Investor presentation", scheduledAt: "2026-12-01T14:35:00Z", verifiedOn: "2026-11-28" });
    expect(nvda[0].url).toMatch(/^https:\/\/investor.nvidia.com\//);
    const jpm = getCuratedUpcomingEvents("JPM", now);
    expect(jpm.some(event => event.kind === "Earnings call" && event.scheduledAt === "2027-01-14T13:30:00Z")).toBe(true);
    expect(getCuratedUpcomingEvents("AAPL", now)).toEqual([]);
  });
  it("expires passed schedule items and hides records after the verification window", () => {
    expect(getCuratedUpcomingEvents("NVDA", new Date("2026-12-01T14:36:00Z"))).toEqual([]);
    expect(getCuratedUpcomingEvents("JPM", new Date("2026-12-07T00:00:00Z"))).toEqual([]);
    expect(getCuratedUpcomingEvents("JPM", new Date("2026-11-27T23:59:59Z"))).toEqual([]);
  });
});
