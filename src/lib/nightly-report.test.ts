import { describe, expect, it } from "vitest";
import { parseNightlyReport, readNightlyReport, saveNightlyReport, nightlyReportStorageKey } from "./nightly-report";

const hash = "a".repeat(64);
const missing = { status: "missing", reason: "No supplied evidence.", source: null, retrieved_at: null, sha256: null };
const source = { status: "supplied_unverified", reason: "Imported, not independently verified", source: "TEST source", retrieved_at: "2026-11-27T19:00:00Z", sha256: hash };
function fixture() {
  return {
    schema_version: 1, report_type: "nightly_review", user_attested_authorized: true, live_execution: false, automatic_strategy_changes: false,
    session: "2026-11-27", exchange: "NYSE", timezone: "America/New_York", reviewed_at: "2026-11-27T20:00:00Z",
    state: "partial", timing: "on_time", report_id: hash,
    calendar: { ...source, coverage_start: "2026-11-25", coverage_end: "2026-11-30", session_status: "open",
      open_at: "2026-11-27T14:30:00Z", close_at: "2026-11-27T18:00:00Z", closed_reason: null,
      previous_session: "2026-11-25", previous_close_at: "2026-11-25T21:00:00Z" },
    benchmark: { ...source, symbol: "SPY", currency: "USD", adjustment_method: "split_adjusted_close",
      previous_close: "100", previous_as_of: "2026-11-25T21:00:00Z", session_close: "101", session_as_of: "2026-11-27T18:00:00Z" },
    paper: { ...source, opening_equity_cents: 100000, opening_as_of: "2026-11-25T21:00:00Z",
      closing_equity_cents: 102000, closing_as_of: "2026-11-27T18:00:00Z", cash_flows_cents: 0, fees_included: true,
      fill_count: 1, gross_cents: 2000, fees_cents: 10,
      fills: [{ symbol: "TEST", side: "buy", quantity: 2, price_cents: 1000, fee_cents: 10, at: "2026-11-27T15:00:00Z" }] },
    strategy: missing,
    comparison: { benchmark_return_percent: "1.000000", paper_return_percent: "2.000000", difference_percentage_points: "1.000000", basis: "Matched close-to-close hypothetical paper net of fees and price-only benchmark." },
    inputs: { calendar_sha256: hash, evidence_sha256: hash, strategy_sha256: hash },
  };
}

describe("nightly report file validation", () => {
  it("accepts a dated, explicitly imported and unverified post-session report", () => {
    const result = parseNightlyReport(fixture());
    expect(result?.state).toBe("partial");
    expect(result?.paper?.status).toBe("supplied_unverified");
    expect(result?.comparison?.paper_return_percent).toBe("2.000000");
  });

  it("rejects conflicting trading flags, session timing, timestamps, and comparison math", () => {
    const original = fixture();
    expect(parseNightlyReport({ ...original, live_execution: true })).toBeNull();
    expect(parseNightlyReport({ ...original, automatic_strategy_changes: true })).toBeNull();
    expect(parseNightlyReport({ ...original, state: "complete" })).toBeNull();
    expect(parseNightlyReport({ ...original, reviewed_at: "2026-11-27T17:00:00Z" })).toBeNull();
    expect(parseNightlyReport({ ...original, benchmark: { ...original.benchmark, session_as_of: "2026-11-27T21:00:00Z" } })).toBeNull();
    expect(parseNightlyReport({ ...original, paper: { ...original.paper, fees_cents: 0 } })).toBeNull();
    expect(parseNightlyReport({ ...original, comparison: { ...original.comparison, paper_return_percent: "50" } })).toBeNull();
    expect(parseNightlyReport({ ...original, paper: missing })).toBeNull();
  });

  it("keeps missing evidence null and never turns missing into zero", () => {
    const original = fixture();
    expect(parseNightlyReport({ ...original, paper: missing, comparison: null })?.comparison).toBeNull();
    expect(parseNightlyReport({ ...original, state: "missed", timing: "late", reviewed_at: "2026-11-28T05:10:00Z", paper: missing, comparison: null })?.state).toBe("missed");
  });

  it("keeps sanitized reports local and fails closed on unavailable or malformed storage", () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    expect(readNightlyReport(storage).status).toBe("empty");
    expect(saveNightlyReport({ ...fixture(), extraPrivateField: "do not keep" }, storage)).toBe(true);
    expect(values.get(nightlyReportStorageKey)).not.toContain("extraPrivateField");
    expect(readNightlyReport(storage).status).toBe("ready");
    storage.setItem(nightlyReportStorageKey, "{garbage");
    expect(readNightlyReport(storage).status).toBe("invalid");
    const blocked = { getItem: () => { throw Error(); }, setItem: () => { throw Error(); } };
    expect(readNightlyReport(blocked).status).toBe("unavailable");
    expect(saveNightlyReport(fixture(), blocked)).toBe(false);
  });
});
