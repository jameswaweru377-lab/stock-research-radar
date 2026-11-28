import { describe, expect, it } from "vitest";
import { importCorporateActions, reconcileSplitReturn, MAX_ACTION_BYTES, MAX_ACTION_ROWS } from "./market-evidence";

const at = "2026-11-28T12:00:00Z";
const header = "symbol,event_type,effective_date,evidence_date,source_kind,source_url,new_shares,old_shares,cash_dividend_usd";
const sec = "https://www.sec.gov/Archives/edgar/data/123456/000012345626000001/example.htm";
const row = (type: string, effective: string, newShares = "", oldShares = "", amount = "", url = sec, evidence = "2026-01-01", kind = "sec-filing") =>
  ["EXEL", type, effective, evidence, kind, url, newShares, oldShares, amount].join(",");
const base = {
  symbol: "EXEL", source: "Authorized daily export", basis: "unadjusted", currency: "USD",
  startDate: "2026-01-02", endDate: "2026-06-10", startClose: "100.00000000", endClose: "55.00000000",
  coverageReviewed: true, coverageSource: "Reviewed issuer and exchange records",
};
const actions = (...rows: string[]) => importCorporateActions([header, ...rows].join("\n"), "EXEL", at);

describe("corporate action evidence", () => {
  it("imports documented dates, source, ratio and exact USD amount without labeling them verified", () => {
    const dataset = actions(row("forward_split", "2026-06-01", "2", "1"), row("cash_dividend", "2026-04-15", "", "", "0.12345678"));
    expect(dataset.importedAt).toBe("2026-11-28T12:00:00.000Z");
    expect(dataset.events.map(event => [event.type, event.effectiveDate])).toEqual([["cash_dividend", "2026-04-15"], ["forward_split", "2026-06-01"]]);
    expect(dataset.events[0]).toMatchObject({ cashDividendUsd: "0.12345678", sourceKind: "sec-filing", sourceUrl: sec, status: "imported" });
    expect(dataset.events[1]).toMatchObject({ newShares: "2", oldShares: "1", evidenceDate: "2026-01-01", cashDividendUsd: null });
  });

  it("rejects malformed, future, duplicate and mixed-symbol evidence rows", () => {
    const good = row("forward_split", "2026-04-12", "2", "1");
    for (const bad of [
      row("forward_split", "2026-02-30", "2", "1"),
      row("forward_split", "2027-02-01", "2", "1"),
      row("forward_split", "2026-04-12", "1", "2"),
      row("forward_split", "2026-04-12", "2.5", "1"),
      row("reverse_split", "2026-04-12", "1", "0"),
      row("cash_dividend", "2026-04-12", "", "", "0.123456789"),
      row("cash_dividend", "2026-04-12", "", "", "-1"),
      row("spin_off", "2026-04-12", "2", "1"),
      row("forward_split", "2026-04-12", "2", "1", "", "https://sec.gov.evil.test/Archives/edgar/data/123/example"),
      row("forward_split", "2026-04-12", "2", "1", "", "javascript:alert(1)"),
      row("forward_split", "2026-04-12", "2", "1", "", "https://127.0.0.1/source", "2026-01-01", "issuer-ir"),
      row("forward_split", "2026-04-12", "2", "1", "", "https://foo.localhost/source", "2026-01-01", "issuer-ir"),
      good.replace("EXEL", "ANF"),
      row("forward_split", "2026-04-12", "2", "1", "", sec, "2027-01-01"),
    ]) expect(() => actions(bad)).toThrow();
    expect(() => actions(good, good)).toThrow(/duplicate/i);
    expect(() => actions(good, row("reverse_split", "2026-04-12", "1", "2"))).toThrow(/duplicate/i);
  });

  it("bounds import size and row count and supports header-only absence reports", () => {
    expect(actions().events).toEqual([]);
    expect(() => importCorporateActions("x".repeat(MAX_ACTION_BYTES + 1), "EXEL", at)).toThrow(/size/i);
    expect(() => importCorporateActions(header + "\n" + "x\n".repeat(MAX_ACTION_ROWS + 1), "EXEL", at)).toThrow(/rows/i);
    expect(() => importCorporateActions("symbol,event_type\nEXEL,forward_split", "EXEL", at)).toThrow(/header/i);
  });
});

describe("conditional split reconciliation", () => {
  it("computes a precise split-only return over documented forward and reverse splits", () => {
    const forward = actions(row("forward_split", "2026-06-01", "2", "1"));
    expect(reconcileSplitReturn(base, forward, at)).toMatchObject({ status: "imported", percent: "10.0000", appliedSplits: 1, asOf: base.endDate });
    const reverse = actions(row("reverse_split", "2026-06-01", "1", "5"));
    expect(reconcileSplitReturn({ ...base, startClose: "20", endClose: "110" }, reverse, at).percent).toBe("10.0000");
    const multiple = actions(row("forward_split", "2026-04-01", "3", "2"), row("reverse_split", "2026-05-01", "1", "3"));
    expect(reconcileSplitReturn({ ...base, startClose: "0.00000003", endClose: "0.00000007" }, multiple, at).percent).toBe("16.6667");
    expect(reconcileSplitReturn({ ...base, startClose: "3", endClose: "2" }, actions(), at).percent).toBe("-33.3333");
  });

  it("uses effective dates after the starting close through the ending close only", () => {
    const dataset = actions(row("forward_split", "2026-01-02", "5", "1"), row("forward_split", "2026-06-10", "2", "1"), row("reverse_split", "2026-07-01", "1", "2"));
    expect(reconcileSplitReturn(base, dataset, at)).toMatchObject({ percent: "10.0000", appliedSplits: 1 });
  });

  it("does not apply splits twice and excludes cash dividends from price return", () => {
    const dataset = actions(row("forward_split", "2026-06-01", "2", "1"), row("cash_dividend", "2026-05-01", "", "", "3.5"));
    expect(reconcileSplitReturn({ ...base, basis: "split-adjusted", startClose: "50" }, dataset, at)).toMatchObject({ percent: "10.0000", appliedSplits: 0, documentedDividends: 1 });
  });

  it("fails closed on missing coverage, evidence dataset, unknown basis, wrong symbol or disruptive actions", () => {
    const split = actions(row("forward_split", "2026-06-01", "2", "1"));
    for (const bad of [
      reconcileSplitReturn({ ...base, coverageReviewed: false }, split, at),
      reconcileSplitReturn({ ...base, coverageSource: "" }, split, at),
      reconcileSplitReturn(base, null, at),
      reconcileSplitReturn({ ...base, basis: "unknown" }, split, at),
      reconcileSplitReturn({ ...base, symbol: "ANF" }, split, at),
      reconcileSplitReturn(base, actions(row("spin_off", "2026-06-01")), at),
      reconcileSplitReturn(base, actions(row("symbol_change", "2026-06-01")), at),
    ]) expect(bad).toMatchObject({ status: "unavailable", percent: null });
  });

  it("rejects invalid or noncomparable USD endpoint prices and dates", () => {
    for (const changed of [
      { startClose: "0" }, { endClose: "1e5" }, { endClose: "1.000000001" }, { currency: "KES" },
      { startDate: "2026-02-30" }, { endDate: base.startDate }, { endDate: "2027-01-01" }, { source: "" },
    ]) expect(reconcileSplitReturn({ ...base, ...changed }, actions(), at)).toMatchObject({ status: "unavailable", percent: null });
  });
});
