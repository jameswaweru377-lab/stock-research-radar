/** Stock split history for chart markers and the reverse-split warning.
 * Source: Alpaca /v1/corporate-actions (forward_split and reverse_split), the same free
 * market-data key the price charts use. Charts stay split-adjusted; these records only
 * show where the splits were, so old adjusted prices are not misread.
 */
import { fetchWithoutRedirect } from "../fetch-without-redirect";

export type SplitEvent = {
  /** Ex-date (YYYY-MM-DD): the first session traded on the new share count. */
  date: string;
  kind: "forward" | "reverse";
  newRate: number;
  oldRate: number;
  /** "10-for-1 split" or "1-for-100 reverse split". */
  label: string;
};
export type SplitHistory = {
  status: "ok" | "partial" | "unavailable";
  symbol: string;
  source: "Alpaca corporate actions";
  retrievedAt: string | null;
  /** Oldest first. */
  splits: SplitEvent[];
  reason?: string;
};
export type ReverseSplitWarning = { count: number; sinceYear: number; label: string; detail: string };

const SOURCE = "Alpaca corporate actions" as const;
const symbolPattern = /^[A-Z][A-Z0-9.-]{0,14}$/;
const record = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
function day(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === v;
}
/** 10 -> "10", 1.5 -> "1.5", 0.3333 -> "0.333". */
const rate = (n: number) => String(Number(n.toFixed(3)));

export function splitLabel(kind: SplitEvent["kind"], newRate: number, oldRate: number): string {
  return rate(newRate) + "-for-" + rate(oldRate) + (kind === "reverse" ? " reverse split" : " split");
}

export function normalizeSplitHistory(raw: unknown, symbol: string, now: Date): SplitHistory {
  const retrievedAt = Number.isFinite(now.valueOf()) ? now.toISOString() : null;
  const root = record(raw), actions = record(root?.corporate_actions);
  if (!symbolPattern.test(symbol) || !root || !actions) return { status: "unavailable", symbol, source: SOURCE, retrievedAt, splits: [], reason: "The provider response could not be read." };
  let partial = typeof root.next_page_token === "string" && root.next_page_token !== "";
  const seen = new Set<string>(), splits: SplitEvent[] = [];
  for (const [key, kind] of [["forward_splits", "forward"], ["reverse_splits", "reverse"]] as const) {
    const list = actions[key];
    if (list === undefined || list === null) continue;
    if (!Array.isArray(list)) { partial = true; continue; }
    for (const item of list) {
      const r = record(item);
      if (!r) { partial = true; continue; }
      const names = [r.symbol, r.new_symbol, r.old_symbol].filter((s): s is string => typeof s === "string");
      if (!names.includes(symbol)) continue;
      const newRate = r.new_rate, oldRate = r.old_rate, date = r.ex_date;
      if (!day(date) || !positive(newRate) || !positive(oldRate) || (kind === "forward" ? newRate <= oldRate : newRate >= oldRate)) { partial = true; continue; }
      const id = typeof r.id === "string" ? r.id : kind + date + newRate + ":" + oldRate;
      const twin = kind + date + newRate + ":" + oldRate;
      if (seen.has(id) || seen.has(twin)) continue;
      seen.add(id); seen.add(twin);
      splits.push({ date, kind, newRate, oldRate, label: splitLabel(kind, newRate, oldRate) });
    }
  }
  splits.sort((a, b) => a.date.localeCompare(b.date));
  return { status: partial ? "partial" : "ok", symbol, source: SOURCE, retrievedAt, splits,
    ...(partial ? { reason: "Some split records were incomplete or beyond one page, so this list may miss a split." } : {}) };
}

/** Reverse splits in the last five years. One is a warning sign; several almost always
 * follow a long fall that cost earlier owners most of their money. */
export function reverseSplitWarning(splits: SplitEvent[], now: Date, years = 5): ReverseSplitWarning | null {
  if (!Number.isFinite(now.valueOf())) return null;
  const from = new Date(Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth(), now.getUTCDate())).toISOString().slice(0, 10);
  const recent = splits.filter(s => s.kind === "reverse" && s.date >= from && s.date <= now.toISOString().slice(0, 10));
  if (!recent.length) return null;
  const sinceYear = Number(recent.map(s => s.date).sort()[0].slice(0, 4));
  const count = recent.length;
  return {
    count, sinceYear,
    label: (count === 1 ? "1 reverse split" : count + " reverse splits") + " since " + sinceYear,
    detail: "A reverse split merges shares, usually after a long price fall, to keep the price above an exchange minimum. "
      + "Because past prices are adjusted, older prices on the chart look much higher than they traded at the time. "
      + (count > 1 ? "Repeated reverse splits usually mean owners lost most of their money." : "It often means owners from before had heavy losses."),
  };
}

export function splitsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.ALPACA_API_KEY?.trim() && env.ALPACA_API_SECRET?.trim());
}

export async function fetchSplitHistory(symbol: string, now = new Date(), env: Record<string, string | undefined> = process.env, fetcher: typeof fetch = fetch): Promise<SplitHistory> {
  const unavailable = (reason: string): SplitHistory => ({ status: "unavailable", symbol, source: SOURCE, retrievedAt: null, splits: [], reason });
  if (!symbolPattern.test(symbol)) return unavailable("Invalid symbol.");
  if (!splitsEnabled(env)) return unavailable("Market data key is not configured.");
  try {
    const url = new URL("https://data.alpaca.markets/v1/corporate-actions");
    url.search = new URLSearchParams({ symbols: symbol, types: "forward_split,reverse_split", start: "2000-01-01", end: now.toISOString().slice(0, 10), limit: "1000", sort: "asc" }).toString();
    const response = await fetchWithoutRedirect(url, { method: "GET", cache: "no-store", signal: AbortSignal.timeout(8000),
      headers: { "APCA-API-KEY-ID": env.ALPACA_API_KEY!, "APCA-API-SECRET-KEY": env.ALPACA_API_SECRET!, Accept: "application/json" } }, fetcher);
    if (!response.ok) { await response.body?.cancel().catch(() => undefined); return unavailable("Split records are unavailable right now (HTTP " + response.status + ")."); }
    if (Number(response.headers.get("content-length")) > 2_000_000) { await response.body?.cancel(); return unavailable("Split records response was too large."); }
    return normalizeSplitHistory(await response.json(), symbol, now);
  } catch { return unavailable("Split records could not be read."); }
}
