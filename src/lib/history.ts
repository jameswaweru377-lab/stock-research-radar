import { normalizeSymbol } from "./data/symbol";
import { adjustedReturn } from "./data/quality";
import type { DataResult } from "./data/types";

export const MAX_HISTORY_BYTES = 1024 * 1024;
export const MAX_HISTORY_ROWS = 10_000;
export const historyAdjustments = ["split-adjusted", "unadjusted", "unknown"] as const;
type Adjustment = (typeof historyAdjustments)[number];

export type HistoryMetadata = { symbol: string; source: string; adjustment: Adjustment; currency: "USD" };
export type HistoryBar = {
  date: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  volume: number | null;
};
export type HistorySeries = {
  metadata: HistoryMetadata;
  importedAt: string;
  bars: HistoryBar[];
  wasReordered: boolean;
};

function metadataFrom(input: { symbol: string; source: string; adjustment: string; currency: string }): HistoryMetadata {
  const symbol = normalizeSymbol(input.symbol);
  if (!symbol) throw new Error("Enter a valid single stock symbol.");
  const source = input.source.trim();
  if (!source || source.length > 120) throw new Error("Specify the export source, using 1–120 characters.");
  if (!historyAdjustments.some(item => item === input.adjustment)) throw new Error("Choose an explicit price adjustment basis.");
  if (input.currency !== "USD") throw new Error("Confirm that the file contains USD prices.");
  return { symbol, source, adjustment: input.adjustment as Adjustment, currency: "USD" };
}

// RFC-style quoted cells, escaped double quotes, LF/CRLF, optional leading BOM.
// Parse no more than MAX_HISTORY_ROWS + header, even for repeated invalid rows.
function readCsv(text: string): string[][] {
  if (new TextEncoder().encode(text).length > MAX_HISTORY_BYTES) throw new Error("CSV exceeds the 1 MiB file size limit.");
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  let closedQuote = false;
  function pushCell() {
    row.push(value.trim());
    value = "";
    closedQuote = false;
  }
  function pushRow() {
    pushCell();
    if (row.length > 1 || row.some(cell => cell !== "")) {
      rows.push(row);
      if (rows.length > MAX_HISTORY_ROWS + 1) throw new Error("CSV exceeds the 10,000 data rows limit.");
    }
    row = [];
  }
  const input = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (quoted) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          value += '"';
          index++;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else value += char;
    } else if (char === '"') {
      if (value.trim() || closedQuote) throw new Error("Unexpected quote in CSV field.");
      value = "";
      quoted = true;
    } else if (char === ",") {
      pushCell();
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && input[index + 1] === "\n") index++;
      pushRow();
    } else {
      if (closedQuote && char.trim()) throw new Error("Unexpected text after a closing CSV quote.");
      value += char;
    }
  }
  if (quoted) throw new Error("Unclosed CSV quote.");
  if (value || row.length || closedQuote) pushRow();
  return rows;
}

function validDate(value: string, lastDate: string): boolean {
  const instant = Date.parse(value + "T00:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === value &&
    value <= lastDate;
}

function numeric(value: string, field: string): number | null {
  if (value === "") return null;
  if (!/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) throw new Error(`${field} is not a plain number.`);
  const number = Number(value);
  if (field === "volume") {
    if (!Number.isSafeInteger(number) || number < 0) throw new Error("Volume must be a nonnegative whole number.");
  } else if (!Number.isFinite(number) || number <= 0) {
    throw new Error(`${field} must be a finite positive price.`);
  }
  return number;
}

function normalizeHeader(value: string): string {
  const lower = value.trim().toLowerCase();
  if (lower === "time") return "date";
  if (lower === "ticker") return "symbol";
  return lower;
}

export function importHistoryCsv(
  text: string,
  input: { symbol: string; source: string; adjustment: string; currency: string },
  importedAt = new Date().toISOString(),
): HistorySeries {
  const metadata = metadataFrom(input);
  const imported = new Date(importedAt);
  if (!Number.isFinite(imported.getTime())) throw new Error("Import time is invalid.");
  const lastDate = imported.toISOString().slice(0, 10);
  const records = readCsv(text);
  const header = records.shift()?.map(normalizeHeader) ?? [];
  if (new Set(header).size !== header.length) throw new Error("CSV has duplicate column headers.");
  if (!header.includes("date") || !header.includes("close")) throw new Error("CSV requires date and close column headers.");
  if (!records.length) throw new Error("CSV contains no historical observations.");
  const dates = new Set<string>();
  let wasReordered = false;
  let previous = "";
  const bars = records.map((row, index): HistoryBar => {
    try {
      if (row.length !== header.length) throw new Error("Column count does not match the header.");
      const get = (name: string) => row[header.indexOf(name)] ?? "";
      const date = get("date");
      if (!validDate(date, lastDate)) throw new Error("Use a valid YYYY-MM-DD date, no later than today.");
      if (dates.has(date)) throw new Error("Duplicate date; choose a single daily observation per date.");
      dates.add(date);
      if (date < previous) wasReordered = true;
      previous = date;
      if (header.includes("symbol") && normalizeSymbol(get("symbol")) !== metadata.symbol) {
        throw new Error("Symbol must match the selected single symbol.");
      }
      const open = numeric(get("open"), "open");
      const high = numeric(get("high"), "high");
      const low = numeric(get("low"), "low");
      const close = numeric(get("close"), "close");
      const volume = numeric(get("volume"), "volume");
      if (high !== null && low !== null && high < low) throw new Error("High cannot be below low.");
      for (const [name, price] of [["open", open], ["close", close]] as const) {
        if (price !== null && ((high !== null && price > high) || (low !== null && price < low))) {
          throw new Error(`${name} must fall within the reported low and high.`);
        }
      }
      return { date, open, high, low, close, volume };
    } catch (error) {
      throw new Error(`CSV row ${index + 2}: ${error instanceof Error ? error.message : "Invalid observation."}`);
    }
  });
  if (wasReordered) bars.sort((a, b) => a.date.localeCompare(b.date));
  return { metadata, importedAt: imported.toISOString(), bars, wasReordered };
}

function result(series: HistorySeries, data: number | null, notes: string[]): DataResult<number> {
  return {
    status: data === null ? "unavailable" : "imported",
    data,
    source: series.metadata.source,
    asOf: series.bars.at(-1)?.date ?? null,
    retrievedAt: series.importedAt,
    adjustmentMethod: series.metadata.adjustment,
    notes,
  };
}

function average(series: HistorySeries, size: number): DataResult<number> {
  const window = series.bars.slice(-size);
  const basis = "Mean of the final " + size + " observed rows, not verified trading sessions.";
  if (window.length < size || window.some(bar => bar.close === null)) {
    return result(series, null, [basis, "Insufficient complete close observations."]);
  }
  const mean = window.reduce((sum, bar) => sum + bar.close! / size, 0);
  return result(series, Number.isFinite(mean) ? mean : null, [basis]);
}

export function summarizeHistory(series: HistorySeries) {
  const first = series.bars[0];
  const last = series.bars.at(-1);
  const closeCoverage = series.bars.filter(bar => bar.close !== null).length;
  const complete = closeCoverage === series.bars.length;
  const canReturn = complete && series.bars.length >= 2 && series.metadata.adjustment === "split-adjusted";
  const returnValue = canReturn ? adjustedReturn(first.close, last!.close, series.metadata.adjustment) : null;
  return {
    latestClose: result(series, last?.close ?? null, ["Last dated row, not a live quote."]),
    latestVolume: result(series, last?.volume ?? null, ["Last dated row; shares reported by the source."]),
    sma20: average(series, 20),
    sma50: average(series, 50),
    sma200: average(series, 200),
    fileReturn: result(series, returnValue, returnValue === null
      ? ["Requires at least two observations with no missing close rows and a confirmed split-adjusted price basis."]
      : ["Split-adjusted price change between the first and final imported observations; excludes dividends."]),
    closeCoverage,
  };
}

export function historyChart(bars: HistoryBar[], width: number, height: number) {
  const known = bars.flatMap(bar => bar.close === null ? [] : [bar.close]);
  if (!known.length) return { path: "", dots: [] as [number, number][], min: null, max: null, points: 0 };
  const min = Math.min(...known);
  const max = Math.max(...known);
  const start = Date.parse(bars[0].date);
  const span = Date.parse(bars.at(-1)!.date) - start;
  const segments: string[] = [];
  const dots: [number, number][] = [];
  let previous: [number, number] | null = null;
  let segmentLength = 0;
  function closeSegment() {
    if (segmentLength === 1 && previous) dots.push(previous);
    previous = null;
    segmentLength = 0;
  }
  for (const bar of bars) {
    if (bar.close === null) {
      closeSegment();
      continue;
    }
    const x = span === 0 ? width / 2 : (Date.parse(bar.date) - start) / span * width;
    const y = max === min ? height / 2 : height - (bar.close - min) / (max - min) * height;
    const point: [number, number] = [Number(x.toFixed(2)), Number(y.toFixed(2))];
    segments.push(`${previous ? "L" : "M"}${point[0]},${point[1]}`);
    previous = point;
    segmentLength++;
  }
  closeSegment();
  return { path: segments.join(" "), dots, min, max, points: known.length };
}
