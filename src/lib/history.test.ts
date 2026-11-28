import { describe, expect, it } from "vitest";
import { importHistoryCsv, summarizeHistory, historyChart, MAX_HISTORY_BYTES, MAX_HISTORY_ROWS } from "./history";

const metadata = { symbol: " exel ", source: "User-selected vendor export", adjustment: "split-adjusted" as const, currency: "USD" };
const importedAt = "2026-11-28T12:00:00.000Z";
const full = ["Date,Open,High,Low,Close,Volume,Symbol", "2026-11-03,10,15,9,12,0,EXEL", "2026-11-04,12,16,11,14,100,EXEL"].join("\r\n");

describe("historical CSV imports", () => {
  it("retains verified structure without inventing any values or times", () => {
    const result = importHistoryCsv("\ufeff" + full, metadata, importedAt);
    expect(result.metadata).toEqual({ symbol: "EXEL", source: "User-selected vendor export", adjustment: "split-adjusted", currency: "USD" });
    expect(result.importedAt).toBe(importedAt);
    expect(result.bars).toEqual([
      { date: "2026-11-03", open: 10, high: 15, low: 9, close: 12, volume: 0 },
      { date: "2026-11-04", open: 12, high: 16, low: 11, close: 14, volume: 100 },
    ]);
  });

  it("supports quoted fields and explicitly missing optional observations", () => {
    const result = importHistoryCsv('date,close,volume,comment\n"2026-11-03","12","","quoted, field"\n2026-11-04,,,', metadata, importedAt);
    expect(result.bars).toEqual([
      { date: "2026-11-03", close: 12, open: null, high: null, low: null, volume: null },
      { date: "2026-11-04", close: null, open: null, high: null, low: null, volume: null },
    ]);
  });

  it("requires explicit valid source, symbol, currency, adjustment and date/close headers", () => {
    for (const bad of [
      { ...metadata, source: " " }, { ...metadata, symbol: "<script>" }, { ...metadata, currency: "EUR" }, { ...metadata, adjustment: "" },
    ]) expect(() => importHistoryCsv(full, bad, importedAt)).toThrow();
    expect(() => importHistoryCsv("date,adj close\n2026-11-03,12", metadata, importedAt)).toThrow(/close/i);
  });

  it("rejects malformed dates, future dates, mixed symbols, invalid prices and volumes", () => {
    const header = "date,open,high,low,close,volume,symbol\n";
    for (const bad of [
      "2026-02-30,10,15,9,12,100,EXEL",
      "2026-11-29,10,15,9,12,100,EXEL",
      "2026-11-03,10,15,9,12,100,ANF",
      "2026-11-03,10,15,9,0,100,EXEL",
      "2026-11-03,10,15,9,Infinity,100,EXEL",
      "2026-11-03,10,15,9,0x12,100,EXEL",
      "2026-11-03,10,15,9,12,-1,EXEL",
      "2026-11-03,10,15,9,12,1.5,EXEL",
      "2026-11-03,10,15,9,16,100,EXEL",
      "2026-11-03,8,15,9,12,100,EXEL",
      "2026-11-03,10,4,9,12,100,EXEL",
    ]) expect(() => importHistoryCsv(header + bad, metadata, importedAt)).toThrow(/row 2/i);
  });

  it("sorts out-of-order observations but rejects duplicates instead of choosing one", () => {
    const out = importHistoryCsv("date,close\n2026-11-04,14\n2026-11-03,12", metadata, importedAt);
    expect(out.bars.map(bar => bar.date)).toEqual(["2026-11-03", "2026-11-04"]);
    expect(out.wasReordered).toBe(true);
    expect(() => importHistoryCsv("date,close\n2026-11-03,14\n2026-11-03,12", metadata, importedAt)).toThrow(/duplicate/i);
  });

  it("rejects oversized input, excessive rows, unequal rows and malformed quoted fields", () => {
    expect(() => importHistoryCsv("a".repeat(MAX_HISTORY_BYTES + 1), metadata, importedAt)).toThrow(/size/i);
    expect(() => importHistoryCsv("date,close\n" + "2026-11-03,12\n".repeat(MAX_HISTORY_ROWS + 1), metadata, importedAt)).toThrow(/rows/i);
    expect(() => importHistoryCsv('date,close\n"2026-11-03,12', metadata, importedAt)).toThrow(/quote/i);
    expect(() => importHistoryCsv("date,close\n2026-11-03", metadata, importedAt)).toThrow(/row 2/i);
    expect(() => importHistoryCsv("date,close\n2026-11-03,12\n,", metadata, importedAt)).toThrow(/row 3/i);
    expect(() => importHistoryCsv("date,close,Close\n2026-11-03,12,14", metadata, importedAt)).toThrow(/duplicate/i);
  });
});

describe("historical summaries", () => {
  it("computes file-span return only on explicitly confirmed split-adjusted complete observations", () => {
    const history = importHistoryCsv(full, metadata, importedAt);
    const summary = summarizeHistory(history);
    expect(summary.latestClose).toMatchObject({ data: 14, source: metadata.source, adjustmentMethod: "split-adjusted", asOf: "2026-11-04", retrievedAt: importedAt, status: "imported" });
    expect(summary.fileReturn.data).toBeCloseTo(16.6666667);
    for (const adjustment of ["unadjusted", "unknown"]) {
      expect(summarizeHistory(importHistoryCsv(full, { ...metadata, adjustment }, importedAt)).fileReturn).toMatchObject({ status: "unavailable", data: null });
    }
    const withGap = importHistoryCsv("date,close\n2026-11-03,12\n2026-11-04,\n2026-11-05,14", metadata, importedAt);
    expect(summarizeHistory(withGap).fileReturn.data).toBeNull();
    expect(summarizeHistory(importHistoryCsv("date,close\n2026-11-03,12", metadata, importedAt)).fileReturn.data).toBeNull();
  });

  it("calculates the actual observed-row moving averages and refuses incomplete windows", () => {
    const csv = "date,close\n" + Array.from({ length: 50 }, (_, index) =>
      new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10) + "," + (index + 1),
    ).join("\n");
    const summary = summarizeHistory(importHistoryCsv(csv, metadata, importedAt));
    expect(summary.sma20.data).toBeCloseTo(40.5);
    expect(summary.sma50.data).toBeCloseTo(25.5);
    expect(summary.sma200.data).toBeNull();
    const missingLatest = csv.replace(/,50$/, ",");
    const incomplete = summarizeHistory(importHistoryCsv(missingLatest, metadata, importedAt));
    expect(incomplete.latestClose.data).toBeNull();
    expect(incomplete.sma20.data).toBeNull();
    expect(incomplete.closeCoverage).toBe(49);
  });

  it("draws line segments on either side of missing observations, with calendar spacing", () => {
    const history = importHistoryCsv("date,close\n2026-11-01,10\n2026-11-02,20\n2026-11-03,\n2026-11-04,30\n2026-11-05,40", metadata, importedAt);
    const chart = historyChart(history.bars, 100, 100);
    expect(chart).toMatchObject({ min: 10, max: 40, points: 4 });
    expect(chart.path.match(/M/g)).toHaveLength(2);
    expect(chart.path).toMatch(/^M0,100 L25,/);
    expect(chart.path).toContain("M75,");
  });
});
