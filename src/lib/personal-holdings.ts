import { exactHoldingTicker } from "./portfolio-delayed";

export type Holding = { account: string; label: string; shares: string | null; valueCents: number | null; appChangeBps?: number; appReferenceValueCents?: number };
export type Snapshot = { day: string; rows: Holding[] };

const maxRows = 100;
const maxSnapshots = 365;
const minChangeBps = -10_000;
const maxChangeBps = 9_999_999_999;
const validChange = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= minChangeBps && value <= maxChangeBps;
function parseChange(text: string) {
  const normalized = text.replace(/^−/, "-").replace(/%$/, "");
  if (!/^[+-]?\d{1,8}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const negative = normalized.startsWith("-");
  const [whole, frac = ""] = normalized.replace(/^[+-]/, "").split(".");
  const magnitude = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  const signed = magnitude && negative ? -magnitude : magnitude;
  return validChange(signed) ? signed : null;
}

const maxCents = 999_999_999_999;
const validValueCents = (value: number) => Number.isSafeInteger(value) && value >= 0 && value <= maxCents;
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
  const {account, label, shares, valueCents, appChangeBps, appReferenceValueCents} = row as Holding;
  const plain = (v: unknown, limit: number): v is string =>
    typeof v === "string" && v.length > 0 && v.length <= limit && v.trim() === v && !v.includes(",") && [...v].every(c => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127);
  return plain(account, 40) && plain(label, 80)
    && (shares === null || (typeof shares === "string" && /^(?:\d{1,12}(?:\.\d{1,16})?|\.\d{1,16})$/.test(shares)))
    && (appChangeBps === undefined || validChange(appChangeBps))
    && (valueCents === null || validValueCents(valueCents))
    && (appReferenceValueCents === undefined || validValueCents(appReferenceValueCents));
}

const key = ({account, label}: Pick<Holding, "account" | "label">) => account.toLowerCase() + "\u0000" + label.toLowerCase();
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
    if (index === 0 && /^account,holding,shares,value usd(?:,app change)?$/i.test(fields.join(","))) continue;
    const [account, label, s, v, change] = fields;
    const bps = change ? parseChange(change) : null;
    const row: Holding = {account, label, shares:s || null, valueCents:v ? amount(v) : null, ...(bps === null ? {} : {appChangeBps:bps})};
    if ((fields.length !== 4 && fields.length !== 5) || !validRow(row) || (v && row.valueCents === null)
      || (change && bps === null) || keys.has(key(row))) {
      throw new Error("Line " + (index + 1) + ": check the fields or remove the duplicate holding in this account.");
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

/** Amend app-reported figures on the latest saved observation, never its market value or lots. */
export function applyAppChanges(history: readonly Snapshot[], day: string, raw: string): Snapshot[] {
  const snapshot = history.find(s => s.day === day);
  if (!snapshot) throw new Error("No saved snapshot for that date.");
  if (history.at(-1)?.day !== day) throw new Error("A newer snapshot was saved. Review the date first.");
  if (raw.length > maxImportLength) throw new Error("This import is too large.");
  const matches = new Set(snapshot.rows.map(key));
  const changes = new Map<string, Pick<Holding, "appChangeBps" | "appReferenceValueCents">>();
  for (const [index,text] of raw.split(/\r?\n/).entries()) {
    if (!text.trim()) continue;
    const fields = text.split(text.includes("\t") ? "\t" : ",").map(x => x.trim());
    const [account,label,change,usd] = fields;
    const prefix = "Line " + (index+1) + ": ";
    const bps = change ? parseChange(change) : null;
    const referenceCents = usd ? amount(usd) : null;
    if ((fields.length !== 3 && fields.length !== 4) || !account || !label
      || (bps === null && referenceCents === null) || (change && bps === null)
      || (usd && (referenceCents === null || !validValueCents(referenceCents)))) {
      throw new Error(prefix + "enter account, exact holding label, and a reported percentage or USD value.");
    }
    const holdingKey = key({account,label});
    if (!matches.has(holdingKey)) throw new Error(prefix + "No matching holding in that account.");
    if (changes.has(holdingKey)) throw new Error(prefix + "Duplicate app change.");
    changes.set(holdingKey,{
      ...(bps === null ? {} : {appChangeBps:bps}),
      ...(referenceCents === null ? {} : {appReferenceValueCents:referenceCents}),
    });
  }
  if (!changes.size) throw new Error("Enter at least one reported change or USD value.");
  return history.map(s => s !== snapshot ? s : {
    ...s, rows:s.rows.map(row => {
      const change = changes.get(key(row));
      return change === undefined ? row : {...row,...change};
    }),
  });
}


// These estimates assume the app change uses the original cost of today's shares as its denominator.
export function estimateStartingCents({valueCents,appChangeBps,appReferenceValueCents}: Holding): number | null {
  const referenceCents = appReferenceValueCents ?? valueCents;
  if (referenceCents === null || appChangeBps === undefined || appChangeBps <= -10_000) return null;
  if (referenceCents === 0 && appChangeBps !== 0) return null;
  const cents = referenceCents * (10_000 / (10_000 + appChangeBps));
  return Number.isSafeInteger(Math.round(cents)) ? cents : null;
}

export function estimateSnapshotChange(rows: readonly Holding[]) {
  let startingCents = 0;
  let valueCents = 0;
  for (const row of rows) {
    const starting = estimateStartingCents(row);
    if (starting === null || row.valueCents === null) return null;
    startingCents += starting;
    valueCents += row.valueCents;
  }
  if (!(startingCents > 0) || !Number.isSafeInteger(Math.round(startingCents))) return null;
  const changeCents = valueCents - startingCents;
  return {startingCents,changeCents,changeRate:changeCents / startingCents};
}

/** Change share counts in one saved observation, without touching its date, prices or app changes. */
export function applyShareCorrections(history:readonly Snapshot[],day:string,raw:string):Snapshot[] {
  const snapshot=history.find(s=>s.day===day);
  if (!snapshot) throw new Error("No saved snapshot for that date.");
  if (raw.length>maxImportLength) throw new Error("This import is too large.");
  const matched=new Map(snapshot.rows.map(row=>[key(row),row]));
  const changes=new Map<string,string>();
  for (const [i,line] of raw.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const [account,label,shares,...rest]=line.split(line.includes("\t")?"\t":",").map(x=>x.trim());
    if (!account || !label || !shares || rest.length) throw new Error("Line "+(i+1)+": enter account, exact holding label, and shares.");
    const rowKey=key({account,label});
    const row=matched.get(rowKey);
    if (!row) throw new Error("Line "+(i+1)+": No matching holding in that account.");
    if (changes.has(rowKey)) throw new Error("Line "+(i+1)+": Duplicate share correction.");
    if (!validRow({...row,shares})) throw new Error("Line "+(i+1)+": enter a non-negative share count.");
    changes.set(rowKey,shares);
  }
  if (!changes.size) throw new Error("Enter at least one share correction.");
  return history.map(s=>s.day!==day?s:{...s,rows:s.rows.map(row=>{
    const shares=changes.get(key(row));
    return shares===undefined?row:{...row,shares};
  })});
}

/** Change only the labels in the latest saved observation. No merging or quantity edits. */
export function applyTickerCorrections(history: readonly Snapshot[], day: string, raw: string): Snapshot[] {
  const snapshot = history.at(-1);
  if (!snapshot || snapshot.day !== day) throw new Error("No matching latest snapshot. Review its date first.");
  if (raw.length > maxImportLength) throw new Error("This import is too large.");
  const matched = new Set(snapshot.rows.map(key));
  const replacements = new Map<string, string>();
  for (const [i, line] of raw.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const [account, label, ticker, ...extra] = line.split(line.includes("\t") ? "\t" : ",").map(v => v.trim());
    const prefix = "Line " + (i + 1) + ": ";
    if (!account || !label || !ticker || extra.length || !exactHoldingTicker(ticker)) {
      throw new Error(prefix + "enter account, exact saved holding label, and exact uppercase ticker.");
    }
    const original = key({ account, label });
    if (!matched.has(original)) throw new Error(prefix + "No matching holding in that account.");
    if (replacements.has(original)) throw new Error(prefix + "Duplicate ticker correction.");
    replacements.set(original, ticker);
  }
  if (!replacements.size) throw new Error("Enter at least one ticker correction.");
  const rows = snapshot.rows.map(row => {
    const ticker = replacements.get(key(row));
    return ticker === undefined ? row : { ...row, label: ticker };
  });
  if (!checkRows(rows)) throw new Error("A ticker correction would create a duplicate holding in the same account. No changes saved.");
  return [...history.slice(0, -1), { ...snapshot, rows }];
}
