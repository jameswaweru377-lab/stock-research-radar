import { describe, expect, it } from "vitest";
import { calendarWindow, normalizeEarningsCalendar, selectCalendar, officialCalendar, type EarningsRow } from "./earnings";

const stamp = "2026-11-29T15:00:00Z";
const header = "symbol,name,reportDate,fiscalDateEnding,estimate,currency\n";
const row = (symbol = "ANF", date = "2026-12-02", fiscal = "2026-10-31") =>
  symbol + ',"Example, Inc. ""Class A""",' + date + "," + fiscal + ",1.2,USD\n";

describe("earnings calendar normalization", () => {
  it("checks dates, parses escaped CSV and preserves missing values as unknown", () => {
    const result = normalizeEarningsCalendar("\uFEFF" + header.replaceAll("\n", "\r\n") + row() + "JPM,Issuer,2027-01-14,,None,USD\n", stamp);
    expect(result.status).toBe("ok");
    expect(result.retrievedAt).toBe(stamp);
    expect(result.window).toEqual({ start: "2026-11-29", end: "2027-02-28" });
    expect(result.rows).toEqual([
      { symbol: "ANF", name: 'Example, Inc. "Class A"', reportDate: "2026-12-02", fiscalDateEnding: "2026-10-31", status: "expected" },
      { symbol: "JPM", name: "Issuer", reportDate: "2027-01-14", fiscalDateEnding: null, status: "expected" },
    ]);
    expect(result.coverage).toMatchObject({ sourceRows: 2, validatedRows: 2, rejectedRows: 0 });
  });

  it("rejects unknown responses, malformed CSV and invalid timestamps", () => {
    for (const payload of ['{"Note":"Rate limit"}', "symbol,name\nANF,Issuer", header + 'ANF,"open quote', header + 'ANF,"closed"x,2027-01-14,2026-12-31,1,USD']) {
      expect(() => normalizeEarningsCalendar(payload, stamp)).toThrow();
    }
    expect(() => normalizeEarningsCalendar(header, "invalid")).toThrow();
  });

  it("does not silently accept dates outside the window, invalid dates, malformed names or fiscal dates after earnings", () => {
    const result = normalizeEarningsCalendar(header + row() +
      row("BAD", "2027-02-30") + row("BAD", "2026-11-28") + row("BAD", "2027-03-01") +
      row("BAD", "2026-12-02", "2027-01-01") + "BAD,<script>,2026-12-02,2026-10-31,1,USD\n" +
      "BAD,Name,2026-12-02,2026-10-31,NaN,USD\n", stamp);
    expect(result.status).toBe("partial");
    expect(result.rows.map(item => item.symbol)).toEqual(["ANF"]);
    expect(result.coverage?.rejectedRows).toBe(6);
    expect(() => normalizeEarningsCalendar(header + row("BAD", "2027-02-30"), stamp)).toThrow();
  });

  it("deduplicates exact rows but excludes conflicting dates for the same period", () => {
    const result = normalizeEarningsCalendar(header + row() + row() +
      row("JPM", "2027-01-14", "2026-12-31") + row("JPM", "2027-01-21", "2026-12-31"), stamp);
    expect(result.rows.map(item => item.symbol)).toEqual(["ANF"]);
    expect(result.coverage).toMatchObject({ sourceRows: 4, validatedRows: 1, duplicateRows: 1, rejectedRows: 2 });
    expect(result.status).toBe("partial");
  });

  it("uses the New York calendar date, not an invented release time", () => {
    expect(calendarWindow(new Date("2026-11-30T01:00:00Z"))).toEqual({ start: "2026-11-29", end: "2027-02-28" });
    expect(calendarWindow(new Date("2026-08-31T15:00:00Z"))).toEqual({ start: "2026-08-31", end: "2026-11-30" });
  });
});

describe("date and company filters", () => {
  const result = normalizeEarningsCalendar(header + row() + row("JPM", "2027-01-14", "2026-12-31") +
    row("OTHER", "2026-12-02"), stamp);
  it("filters to the curated research scope, date range and a case-independent query", () => {
    const chosen = selectCalendar(result.rows, { query: "anf", horizon: "7", page: 1 }, new Date(stamp));
    expect(chosen.rows.map((value: EarningsRow) => value.symbol)).toEqual(["ANF"]);
    expect(selectCalendar(result.rows, { query: "", horizon: "7", page: 1 }, new Date(stamp)).rows.map(value => value.symbol)).toEqual(["ANF"]);
    expect(selectCalendar(result.rows, { query: "", horizon: "all", page: 1 }, new Date("2026-12-03T15:00:00Z")).rows.map(value => value.symbol)).toEqual(["JPM"]);
  });
  it("shows only manually verified, non-expired official events", () => {
    const events = officialCalendar(new Date(stamp));
    expect(events).toHaveLength(3);
    expect(events.every(event => event.status === "announced" && event.url.startsWith("https://"))).toBe(true);
    expect(officialCalendar(new Date("2026-12-07T00:00:00Z"))).toEqual([]);
  });
});
