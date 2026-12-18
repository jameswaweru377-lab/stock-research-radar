/** Date-only earnings estimates, kept separate from primary issuer announcements.
 * A provider's expected report date is not an issuer-confirmed release time.
 * https://www.alphavantage.co/documentation/#earnings-calendar
 */
import { normalizeSymbol } from "../data/symbol";
import { researchSymbols } from "../data/seed";
import { getCuratedUpcomingEvents } from "../sec/events";

export const EARNINGS_SOURCE = "Alpha Vantage Earnings Calendar";
export const EARNINGS_SOURCE_URL = "https://www.alphavantage.co/documentation/#earnings-calendar";
export const MAX_CALENDAR_BYTES = 2 * 1024 * 1024;
export const MAX_CALENDAR_ROWS = 30_000;
const PAGE_SIZE = 25;
const EXPECTED_HEADER = ["symbol", "name", "reportDate", "fiscalDateEnding", "estimate", "currency"];
const trackedSymbols = new Set<string>(researchSymbols);
const newYorkDate = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

type DateWindow = { start: string; end: string };
export type EarningsRow = { symbol: string; name: string; reportDate: string; fiscalDateEnding: string | null; status: "expected"; quarter?: number; timing?: string };
export type EarningsCoverage = { sourceRows: number; validatedRows: number; rejectedRows: number; duplicateRows: number; researchRows: number };
export type EarningsCalendar = {
  source: string; sourceUrl: string;
  sourceKind: "provider estimates";
  status: "ok" | "partial" | "unavailable"; reason: string;
  retrievedAt: string | null; window: DateWindow | null;
  rows: EarningsRow[]; coverage: EarningsCoverage | null;
};
export type CalendarFilter = { query: string; horizon: "7" | "30" | "all"; page: number };

function dateValue(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value ? parsed : null;
}

export function calendarWindow(now: Date): DateWindow {
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid calendar timestamp.");
  const parts = Object.fromEntries(newYorkDate.formatToParts(now).map(part => [part.type, part.value]));
  const start = [parts.year, parts.month, parts.day].join("-");
  const date = new Date(start + "T00:00:00Z");
  const month = date.getUTCMonth() + 3;
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), month + 1, 0)).getUTCDate();
  date.setUTCMonth(month, Math.min(lastDay, date.getUTCDate()));
  return { start, end: date.toISOString().slice(0, 10) };
}

function blankPoint(value: string): boolean {
  return ["", "none", "null", "na", "n/a", "-"].includes(value.toLowerCase());
}

/** Bounded CSV state machine: no permissive split(",") parsing, row-shape
 * inference, HTML/JSON fallback or tolerance of broken quoting. */
function parseCsv(text: string): string[][] {
  if (new TextEncoder().encode(text).byteLength > MAX_CALENDAR_BYTES) throw new Error("Calendar exceeds the size limit.");
  const input = text.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let row: string[] = [], field = "", quoted = false, closed = false;
  function pushField() {
    if (row.length >= EXPECTED_HEADER.length + 1) throw new Error("Unexpected calendar CSV field count.");
    row.push(field); field = ""; closed = false;
  }
  function pushRow() {
    pushField();
    if (row.length !== 1 || row[0] !== "") {
      if (records.length > MAX_CALENDAR_ROWS) throw new Error("Calendar exceeds the row limit.");
      records.push(row);
    }
    row = [];
  }
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else { field += char; }
    } else if (char === ",") pushField();
    else if (char === "\n" || char === "\r" && input[i + 1] === "\n") {
      pushRow(); if (char === "\r") i++;
    } else if (char === '"' && field === "" && !closed) quoted = true;
    else if (char === '"' || closed || char === "\r") throw new Error("Malformed calendar CSV quoting.");
    else field += char;
    if (field.length > 512) throw new Error("Calendar field exceeds the length limit.");
  }
  if (quoted) throw new Error("Unterminated calendar CSV string.");
  if (field || row.length || closed) pushRow();
  return records;
}

export function unavailableCalendar(reason: string): EarningsCalendar {
  return {
    source: EARNINGS_SOURCE, sourceUrl: EARNINGS_SOURCE_URL, sourceKind: "provider estimates",
    status: "unavailable", reason, retrievedAt: null, window: null, rows: [], coverage: null,
  };
}

export function normalizeEarningsCalendar(text: string, retrievedAt: string): EarningsCalendar {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z$/.test(retrievedAt) ||
      dateValue(retrievedAt.slice(0, 10)) === null) throw new Error("Invalid retrieval timestamp.");
  const window = calendarWindow(new Date(retrievedAt));
  const [header, ...records] = parseCsv(text);
  if (!header || header.length !== EXPECTED_HEADER.length || !header.every((value, i) => value === EXPECTED_HEADER[i]))
    throw new Error("Unrecognized earnings calendar schema.");
  const grouped = new Map<string, { first: EarningsRow; identities: Set<string> }>();
  let rejectedRows = 0, duplicateRows = 0;
  for (const record of records) {
    const [rawSymbol, name, reportDate, fiscalDateEnding, estimate, currency] = record.map(value => value.trim());
    const symbol = rawSymbol && normalizeSymbol(rawSymbol);
    if (record.length !== EXPECTED_HEADER.length || !symbol || rawSymbol !== symbol ||
        !name || name.length > 240 || /[<>\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/u.test(name) ||
        dateValue(reportDate) === null || reportDate < window.start || reportDate > window.end ||
        (!blankPoint(fiscalDateEnding) && (dateValue(fiscalDateEnding) === null || fiscalDateEnding > reportDate)) ||
        (!blankPoint(estimate) && (!/^-?\d+(?:\.\d+)?$/.test(estimate) || !Number.isFinite(Number(estimate)))) ||
        (!blankPoint(currency) && !/^[A-Z]{3}$/.test(currency))) {
      rejectedRows++; continue;
    }
    const row: EarningsRow = { symbol, name, reportDate, fiscalDateEnding: blankPoint(fiscalDateEnding) ? null : fiscalDateEnding, status: "expected" };
    const key = symbol + ":" + (row.fiscalDateEnding ?? "unknown");
    const identity = JSON.stringify([row.reportDate, row.name]);
    const group = grouped.get(key);
    if (!group) grouped.set(key, { first: row, identities: new Set([identity]) });
    else if (group.identities.has(identity)) duplicateRows++;
    else group.identities.add(identity);
  }
  const rows: EarningsRow[] = [];
  for (const group of grouped.values()) {
    if (group.identities.size === 1) rows.push(group.first);
    else rejectedRows += group.identities.size; // Conflicting expected dates or identities; do not choose one arbitrarily.
  }
  if (records.length && !rows.length) throw new Error("No valid earnings estimates returned.");
  rows.sort((a, b) => a.reportDate.localeCompare(b.reportDate) || a.symbol.localeCompare(b.symbol));
  return {
    status: rejectedRows ? "partial" : "ok",
    source: EARNINGS_SOURCE, sourceUrl: EARNINGS_SOURCE_URL, sourceKind: "provider estimates",
    retrievedAt, window, rows,
    coverage: { sourceRows: records.length, validatedRows: rows.length, rejectedRows, duplicateRows, researchRows: rows.filter(row => trackedSymbols.has(row.symbol)).length },
    reason: rejectedRows ? "Some provider rows failed validation or conflicted and were excluded." : "Calendar dates passed structural validation. Issuer confirmation is still required.",
  };
}

/** The feed does not identify listing exchanges, instrument types, or CIKs.
 * Restrict display to the named research profiles; never claim market-wide coverage. */
export function restrictCalendarToResearchList(calendar: EarningsCalendar, additionalSymbols:readonly string[]=[]): EarningsCalendar {
  const allowed=new Set([...trackedSymbols,...additionalSymbols.slice(0,1500)]);
  const rows=calendar.rows.filter(row=>allowed.has(row.symbol));
  return { ...calendar, rows, coverage:calendar.coverage?{...calendar.coverage,researchRows:rows.length}:null };
}

export function parseCalendarFilter(params: { q?: unknown; horizon?: unknown; page?: unknown }): CalendarFilter {
  const query = typeof params.q === "string" ? params.q.trim().replace(/[\u0000-\u001F\u007F]/g, "").slice(0, 80) : "";
  const horizon = params.horizon === "7" || params.horizon === "30" ? params.horizon : "all";
  const parsed = typeof params.page === "string" && /^\d{1,4}$/.test(params.page) ? Number(params.page) : 1;
  return { query, horizon, page: Math.max(1, parsed) };
}

export function selectCalendar(rows: EarningsRow[], filter: CalendarFilter, now: Date, additionalSymbols:readonly string[]=[]): {
  rows: EarningsRow[]; matches: number; page: number; pageCount: number;
} {
  const window = calendarWindow(now), query = filter.query.toLowerCase();
  const end = filter.horizon === "all" ? window.end :
    new Date(Date.parse(window.start + "T00:00:00Z") + (Number(filter.horizon) - 1) * 86_400_000).toISOString().slice(0, 10);
  const allowed=new Set([...trackedSymbols,...additionalSymbols.slice(0,1500)]);
  const matched = rows.filter(row => allowed.has(row.symbol) && row.reportDate >= window.start && row.reportDate <= end &&
    (row.symbol.toLowerCase().includes(query) || row.name.toLowerCase().includes(query)));
  const pageCount = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, filter.page), pageCount);
  return { rows: matched.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), matches: matched.length, page, pageCount };
}

export function officialCalendar(now: Date) {
  return researchSymbols.flatMap(symbol => getCuratedUpcomingEvents(symbol, now))
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
    .map(event => ({ ...event, status: "announced" as const, source: "Official issuer investor relations" as const }));
}

export function selectOfficialCalendar(filter: CalendarFilter, now: Date) {
  const query = filter.query.toLowerCase(), window = calendarWindow(now);
  const end = filter.horizon === "all" ? window.end :
    new Date(Date.parse(window.start + "T00:00:00Z") + (Number(filter.horizon) - 1) * 86_400_000).toISOString().slice(0, 10);
  return officialCalendar(now).filter(event => {
    const date = calendarWindow(new Date(event.scheduledAt)).start;
    return date >= window.start && date <= end &&
      (event.symbol.toLowerCase().includes(query) || event.title.toLowerCase().includes(query));
  });
}
