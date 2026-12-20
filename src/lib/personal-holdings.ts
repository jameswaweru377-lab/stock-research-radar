export type Holding = { account: string; label: string; shares: string | null; valueCents: number | null };
export type Snapshot = { day: string; rows: Holding[] };

const maxRows = 100;
const maxSnapshots = 365;
const maxCents = 999_999_999_999;
export const maxImportLength = 24_000;

export function date(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const ms = Date.parse(day);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day;
}

export function amount(input: string): number | null {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(input)) return null;
  const [whole, fraction = ""] = input.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

function validRow(row: unknown): row is Holding {
  if (!row || typeof row !== "object") return false;
  const {account, label, shares, valueCents} = row as Holding;
  const plain = (v: unknown, limit: number): v is string =>
    typeof v === "string" && v.length > 0 && v.length <= limit && v.trim() === v && !v.includes(",") && [...v].every(c => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127);
  return plain(account, 40) && plain(label, 80)
    && (shares === null || (typeof shares === "string" && /^(?:\d{1,12}(?:\.\d{1,16})?|\.\d{1,16})$/.test(shares)))
    && (valueCents === null || (Number.isSafeInteger(valueCents) && valueCents >= 0 && valueCents <= maxCents));
}

const key = ({account, label}: Holding) => account.toLowerCase() + "\u0000" + label.toLowerCase();
function checkRows(rows: unknown): rows is Holding[] {
  return Array.isArray(rows) && rows.length > 0 && rows.length <= maxRows
    && rows.every(validRow) && new Set(rows.map(key)).size === rows.length;
}

export function parseRows(raw: string): Holding[] {
  if (raw.length > maxImportLength) throw new Error("This import is too large.");
  const rows: Holding[] = [];
  const keys = new Set<string>();
  for (const [index, text] of raw.split(/\r?\n/).entries()) {
    if (!text.trim()) continue;
    const fields = text.split(text.includes("\t") ? "\t" : ",").map(x => x.trim());
    if (index === 0 && fields.join(",").toLowerCase() === "account,holding,shares,value usd") continue;
    const [account, label, s, v] = fields;
    const row = {account, label, shares:s || null, valueCents:v ? amount(v) : null};
    if (fields.length !== 4 || !validRow(row) || (v && row.valueCents === null) || keys.has(key(row))) {
      throw new Error("Line " + (index + 1) + ": check the four fields or remove the duplicate holding in this account.");
    }
    keys.add(key(row));
    rows.push(row);
    if (rows.length > maxRows) throw new Error("Use at most " + maxRows + " holdings per snapshot.");
  }
  if (!rows.length) throw new Error("Enter at least one holding.");
  return rows;
}

export function toDraft(rows: readonly Holding[]) {
  return rows.map(r => [r.account, r.label, r.shares ?? "", ""].join(",")).join("\n");
}

export function withTotals(rows: readonly Holding[]) {
  const known = rows.reduce((sum, row) => sum + (row.valueCents ?? 0), 0);
  const missing = rows.filter(row => row.valueCents === null).length;
  return {known, missing, total: missing ? null : known};
}

export function readHistory(raw: string | null): Snapshot[] {
  if (raw === null) return [];
  const history: unknown = JSON.parse(raw);
  if (!Array.isArray(history) || history.length > maxSnapshots || history.some((s, i) =>
    !s || typeof s.day !== "string" || !date(s.day) || !checkRows(s.rows) || (i && history[i-1].day >= s.day))) {
    throw new Error("Saved holdings could not be read.");
  }
  return history;
}

export function putSnapshot(history: readonly Snapshot[], snapshot: Snapshot) {
  if (!date(snapshot.day) || !checkRows(snapshot.rows)) throw new Error("Check the snapshot date and holdings.");
  if (history.some(item => item.day === snapshot.day)) throw new Error("A snapshot is already saved for that date.");
  if (history.length >= maxSnapshots) throw new Error("This browser has reached the snapshot limit.");
  return [...history, snapshot].sort((a,b) => a.day.localeCompare(b.day));
}
