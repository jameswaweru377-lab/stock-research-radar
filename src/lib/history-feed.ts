/** Optional, bounded read-only historical market-data export. No order endpoint. */
export type HistoryQuery = { symbol: string; start: string; end: string };
export type HistoryRow = { date: string; open: number; high: number; low: number; close: number; volume: number; symbol: string };
const DAY_MS = 86_400_000;
const newYorkDay = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function parseHistoryQuery(params: URLSearchParams, now = new Date()): HistoryQuery | null {
  const symbol = (params.get("symbol") ?? "").trim().toUpperCase();
  const start = params.get("start") ?? "";
  const end = params.get("end") ?? "";
  if (!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol) || !validDate(start) || !validDate(end) ||
      start > end || end >= newYorkDay(now) || start < "2016-01-01" ||
      (Date.parse(end) - Date.parse(start)) / DAY_MS > 1095) return null;
  return { symbol, start, end };
}

export function normalizeHistory(payload: unknown, query: HistoryQuery): HistoryRow[] {
  if (!payload || typeof payload !== "object") throw new Error("Invalid provider response.");
  const result = payload as { bars?: Record<string, unknown>; next_page_token?: unknown };
  if (result.next_page_token) throw new Error("Provider returned a partial page. Request a shorter period.");
  if (!result.bars || !Object.hasOwn(result.bars, query.symbol)) throw new Error("No observations for this symbol and period.");
  const bars = result.bars[query.symbol];
  if (!Array.isArray(bars) || bars.length === 0 || bars.length > 1096) throw new Error("No valid daily observations.");
  const rows: HistoryRow[] = [];
  let last = "";
  for (const bar of bars) {
    if (!bar || typeof bar !== "object" || typeof bar.t !== "string" || !Number.isFinite(Date.parse(bar.t))) throw new Error("Invalid bar timestamp.");
    const date = newYorkDay(new Date(bar.t));
    const { o: open, h: high, l: low, c: close, v: volume } = bar;
    if (date < query.start || date > query.end || date <= last ||
        ![open, high, low, close].every(n => typeof n === "number" && Number.isFinite(n) && n > 0) ||
        high < Math.max(open, close, low) || low > Math.min(open, close, high) ||
        typeof volume !== "number" || !Number.isFinite(volume) || volume < 0) throw new Error("Invalid, duplicate or out-of-range historical bar.");
    rows.push({ date, open, high, low, close, volume, symbol: query.symbol });
    last = date;
  }
  return rows;
}

export function toHistoryCsv(rows: HistoryRow[]): string {
  return "date,open,high,low,close,volume,symbol\n" + rows.map(r =>
    [r.date, r.open, r.high, r.low, r.close, r.volume, r.symbol].join(",")).join("\n") + "\n";
}

export async function getAlpacaHistory(query: HistoryQuery): Promise<HistoryRow[]> {
  const key = process.env.ALPACA_API_KEY;
  const secret = process.env.ALPACA_API_SECRET;
  if (process.env.ALPACA_HISTORY_ENABLED !== "true" || !key || !secret) throw new Error("Historical IEX export is not configured. Import an authorized CSV instead.");
  const url = new URL("https://data.alpaca.markets/v2/stocks/bars");
  const params = { symbols: query.symbol, timeframe: "1Day", start: query.start + "T00:00:00Z", end: query.end + "T23:59:59Z", feed: "iex", adjustment: "split", currency: "USD", sort: "asc", limit: "2000" };
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  const response = await fetch(url, { headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" }, cache: "no-store", redirect: "manual", credentials: "omit", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("The historical IEX feed is unavailable (provider status " + response.status + ").");
  return normalizeHistory(await response.json(), query);
}
