import { normalizeSymbol } from "./data/symbol";

export const MAX_ACTION_BYTES = 256 * 1024;
export const MAX_ACTION_ROWS = 1_000;

export const corporateActionTypes = ["forward_split", "reverse_split", "cash_dividend", "stock_dividend", "spin_off", "merger", "symbol_change", "other"] as const;
const sourceKinds = ["sec-filing", "issuer-ir", "exchange-notice", "authorized-provider"] as const;
export const actionCsvHeader = "symbol,event_type,effective_date,evidence_date,source_kind,source_url,new_shares,old_shares,cash_dividend_usd";

type EventType = (typeof corporateActionTypes)[number];
type SourceKind = (typeof sourceKinds)[number];
export type CorporateAction = {
  symbol: string;
  type: EventType;
  effectiveDate: string;
  evidenceDate: string;
  sourceKind: SourceKind;
  sourceUrl: string;
  newShares: string | null;
  oldShares: string | null;
  cashDividendUsd: string | null;
  status: "imported";
};
export type ActionDataset = { symbol: string; importedAt: string; events: CorporateAction[] };
export type ReconciliationInput = {
  symbol: string;
  source: string;
  basis: string;
  currency: string;
  startDate: string;
  endDate: string;
  startClose: string;
  endClose: string;
  coverageReviewed: boolean;
  coverageSource: string;
};
export type ReconciliationResult = {
  status: "imported" | "unavailable";
  percent: string | null;
  reason: string;
  symbol: string | null;
  source: string;
  startDate: string | null;
  asOf: string | null;
  retrievedAt: string | null;
  adjustmentMethod: "user-evidence-split-only" | "source-split-adjusted" | null;
  appliedSplits: number;
  documentedDividends: number;
  inRangeEvents: number;
  coverageSource: string;
};

function validDate(value: string, latest: string) {
  const instant = Date.parse(value + "T00:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(instant)
    && new Date(instant).toISOString().slice(0, 10) === value && value <= latest;
}

const usdScale = 100_000_000n;
function exactUsd(value: string): bigint {
  if (!/^\d{1,12}(?:\.\d{1,8})?$/.test(value)) throw new Error("USD values need 1–12 integral digits and up to 8 decimal places; no separators or exponents.");
  const [whole, fractional = ""] = value.split(".");
  const scaled = BigInt(whole) * usdScale + BigInt(fractional.padEnd(8, "0"));
  if (scaled <= 0n) throw new Error("USD values must be positive.");
  return scaled;
}

function displayUsd(scaled: bigint) {
  const fraction = (scaled % usdScale).toString().padStart(8, "0").replace(/0+$/, "");
  return (scaled / usdScale).toString() + (fraction ? "." + fraction : "");
}

function shareCount(value: string): bigint {
  if (!/^\d{1,9}$/.test(value) || BigInt(value) <= 0n) throw new Error("Split ratios require positive whole-share counts of at most 9 digits.");
  return BigInt(value);
}

function isSplit(type: string): type is "forward_split" | "reverse_split" {
  return type === "forward_split" || type === "reverse_split";
}

function evidenceUrl(raw: string, kind: SourceKind): string {
  if (raw.length > 512) throw new Error("Evidence URL is too long.");
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("Provide a public HTTPS evidence link."); }
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) || /\.(?:localhost|local|internal|test|invalid|example)$/i.test(url.hostname)) {
    throw new Error("Provide a public HTTPS evidence link without credentials or a local address.");
  }
  if (kind === "sec-filing" && ((url.hostname !== "www.sec.gov" && url.hostname !== "sec.gov") ||
      !/^\/Archives\/edgar\/data\/\d{1,10}\/\d{18}\/[A-Za-z0-9_.-]+$/i.test(url.pathname))) {
    throw new Error("SEC evidence must link directly to a document in the official EDGAR filing archive.");
  }
  return url.href;
}

// Bounded CSV parsing supports BOM, quoted cells, escaped quotes and CR/LF.
function parseRows(text: string): string[][] {
  if (new TextEncoder().encode(text).length > MAX_ACTION_BYTES) throw new Error("Corporate action CSV exceeds the 256 KiB file size limit.");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let closed = false;
  function pushCell() {
    row.push(cell.trim());
    cell = "";
    closed = false;
  }
  function pushRow() {
    pushCell();
    if (row.length > 1 || row[0]) {
      rows.push(row);
      if (rows.length > MAX_ACTION_ROWS + 1) throw new Error("Corporate action CSV exceeds the 1,000 data rows limit.");
    }
    row = [];
  }
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') { cell += '"'; i++; }
        else { quoted = false; closed = true; }
      } else cell += ch;
    } else if (ch === '"') {
      if (cell.trim() || closed) throw new Error("Unexpected CSV quote.");
      cell = "";
      quoted = true;
    } else if (ch === ",") pushCell();
    else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      pushRow();
    } else {
      if (closed && ch.trim()) throw new Error("Unexpected character after a closing CSV quote.");
      cell += ch;
    }
  }
  if (quoted) throw new Error("Unclosed CSV quote.");
  if (cell || row.length || closed) pushRow();
  return rows;
}

export function importCorporateActions(text: string, rawSymbol: string, importedAt = new Date().toISOString()): ActionDataset {
  const symbol = normalizeSymbol(rawSymbol);
  if (!symbol) throw new Error("Enter a valid single stock symbol.");
  const imported = new Date(importedAt);
  if (!Number.isFinite(imported.getTime())) throw new Error("Import time is invalid.");
  const today = imported.toISOString().slice(0, 10);
  const records = parseRows(text);
  const header = records.shift()?.map(cell => cell.toLowerCase()) ?? [];
  const expected = actionCsvHeader.split(",");
  if (header.length !== expected.length || new Set(header).size !== header.length || expected.some(column => !header.includes(column))) {
    throw new Error("CSV header does not match the required corporate action columns.");
  }
  const unique = new Set<string>();
  const events = records.map((row, index): CorporateAction => {
    try {
      if (row.length !== header.length) throw new Error("Column count does not match header.");
      const get = (name: string) => row[header.indexOf(name)];
      if (normalizeSymbol(get("symbol")) !== symbol) throw new Error("Event symbol must match the selected symbol.");
      const type = corporateActionTypes.find(value => value === get("event_type"));
      if (!type) throw new Error("Invalid event type.");
      const effectiveDate = get("effective_date");
      const evidenceDate = get("evidence_date");
      if (!validDate(effectiveDate, today) || !validDate(evidenceDate, today)) throw new Error("Effective and evidence dates require real YYYY-MM-DD dates no later than today.");
      const sourceKind = sourceKinds.find(value => value === get("source_kind"));
      if (!sourceKind) throw new Error("Invalid evidence source kind.");
      const sourceUrl = evidenceUrl(get("source_url"), sourceKind);
      const duplicateKey = effectiveDate + ":" + (isSplit(type) ? "split" : type);
      if (unique.has(duplicateKey)) throw new Error("Duplicate or conflicting event on the same effective date. Resolve this in your source first.");
      unique.add(duplicateKey);
      let newShares: string | null = null;
      let oldShares: string | null = null;
      let cashDividendUsd: string | null = null;
      if (isSplit(type)) {
        const next = shareCount(get("new_shares"));
        const prior = shareCount(get("old_shares"));
        if ((type === "forward_split" && next <= prior) || (type === "reverse_split" && next >= prior)) {
          throw new Error("The new-to-old share ratio conflicts with the split direction.");
        }
        newShares = next.toString();
        oldShares = prior.toString();
      } else if (get("new_shares") || get("old_shares")) throw new Error("Share ratio fields must be blank for non-split events.");
      if (type === "cash_dividend") cashDividendUsd = displayUsd(exactUsd(get("cash_dividend_usd")));
      else if (get("cash_dividend_usd")) throw new Error("Cash dividend amount must be blank for other events.");
      return { symbol, type, effectiveDate, evidenceDate, sourceKind, sourceUrl, newShares, oldShares, cashDividendUsd, status: "imported" };
    } catch (error) {
      throw new Error(`CSV row ${index + 2}: ${error instanceof Error ? error.message : "Invalid event."}`);
    }
  });
  events.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate) || a.type.localeCompare(b.type));
  return { symbol, importedAt: imported.toISOString(), events };
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

function fixedPercent(numerator: bigint, denominator: bigint) {
  const signed = (numerator - denominator) * 1_000_000n; // 100 percent * 10^4 display decimals
  const absolute = signed < 0n ? -signed : signed;
  const rounded = (absolute + denominator / 2n) / denominator;
  return (signed < 0n && rounded !== 0n ? "-" : "") + (rounded / 10_000n).toString() + "." + (rounded % 10_000n).toString().padStart(4, "0");
}

export function reconcileSplitReturn(input: ReconciliationInput, dataset: ActionDataset | null, now = new Date().toISOString()): ReconciliationResult {
  const calculated = new Date(now);
  const symbol = normalizeSymbol(input.symbol);
  const source = input.source.trim();
  const base: ReconciliationResult = {
    status: "unavailable", percent: null, reason: "", symbol, source,
    startDate: null, asOf: null, retrievedAt: Number.isFinite(calculated.getTime()) ? calculated.toISOString() : null,
    adjustmentMethod: null, appliedSplits: 0, documentedDividends: 0, inRangeEvents: 0,
    coverageSource: input.coverageSource.trim(),
  };
  function unavailable(reason: string): ReconciliationResult { return { ...base, reason }; }
  try {
    if (!symbol || !source || source.length > 120 || input.currency !== "USD" || !base.retrievedAt) {
      return unavailable("Enter one symbol, a documented price source, and confirmed USD endpoints.");
    }
    const today = base.retrievedAt.slice(0, 10);
    if (!validDate(input.startDate, today) || !validDate(input.endDate, today) || input.startDate >= input.endDate) {
      return unavailable("Provide two valid completed observation dates in chronological order.");
    }
    base.startDate = input.startDate;
    base.asOf = input.endDate;
    const first = exactUsd(input.startClose);
    const last = exactUsd(input.endClose);
    if (input.basis !== "unadjusted" && input.basis !== "split-adjusted") return unavailable("Price adjustment basis must be documented, either unadjusted or splits-only adjusted.");
    if (!dataset || dataset.symbol !== symbol || dataset.events.length > MAX_ACTION_ROWS || !input.coverageReviewed || !base.coverageSource || base.coverageSource.length > 200) {
      return unavailable("Import matching event evidence, name the sources reviewed for completeness, and confirm review of the complete event history for these endpoints.");
    }
    const relevant = dataset.events.filter(event => event.effectiveDate > input.startDate && event.effectiveDate <= input.endDate);
    base.inRangeEvents = relevant.length;
    if (relevant.some(event => !isSplit(event.type) && event.type !== "cash_dividend")) {
      return unavailable("A documented symbol change, spin-off, merger, stock dividend or other disruptive event requires separate identity or return reconciliation.");
    }
    base.documentedDividends = relevant.filter(event => event.type === "cash_dividend").length;
    let sharesNew = 1n;
    let sharesOld = 1n;
    if (input.basis === "unadjusted") {
      for (const event of relevant) {
        if (!isSplit(event.type)) continue;
        sharesNew *= shareCount(event.newShares ?? "");
        sharesOld *= shareCount(event.oldShares ?? "");
        const divisor = gcd(sharesNew, sharesOld);
        sharesNew /= divisor;
        sharesOld /= divisor;
        base.appliedSplits++;
      }
      base.adjustmentMethod = "user-evidence-split-only";
    } else {
      // Source-adjusted endpoints already share the split price basis; do not adjust twice.
      base.adjustmentMethod = "source-split-adjusted";
    }
    const percent = fixedPercent(last * sharesNew, first * sharesOld);
    if (percent.length > 120) return unavailable("Cumulative split ratio produces an impractically large result; recheck supplied evidence.");
    return {
      ...base, status: "imported", percent,
      reason: "Conditional split-only price change from user-supplied USD endpoints and reviewed event evidence. It excludes dividend reinvestment, is not independently verified, and is not a live quote.",
    };
  } catch (error) {
    return unavailable(error instanceof Error ? error.message : "Invalid reconciliation input.");
  }
}
