export type AlpacaQuote = {
  symbol: string;
  price: number;
  asOf: string;
  previousClose: number | null;
  previousCloseAsOf?: string | null;
  changePercent: number | null;
};
type Snapshot = {
  latestTrade?: { p?: number; t?: string };
  prevDailyBar?: { c?: number; t?: string };
};
export type SnapshotPayload = Record<string, Snapshot>;

export function normalizeAlpacaSnapshots(payload: SnapshotPayload): Record<string, AlpacaQuote> {
  const quotes: Record<string, AlpacaQuote> = {};
  for (const [rawSymbol, snapshot] of Object.entries(payload)) {
    const symbol = rawSymbol.toUpperCase();
    const trade = snapshot.latestTrade;
    if (!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol) || !trade ||
        typeof trade.p !== "number" || !Number.isFinite(trade.p) || trade.p <= 0 ||
        typeof trade.t !== "string" || !Number.isFinite(Date.parse(trade.t))) continue;
    const previousClose = typeof snapshot.prevDailyBar?.c === "number" &&
      Number.isFinite(snapshot.prevDailyBar.c) && snapshot.prevDailyBar.c > 0
      ? snapshot.prevDailyBar.c : null;
    quotes[symbol] = {
      symbol, price: trade.p, asOf: trade.t, previousClose,
      previousCloseAsOf: previousClose !== null && typeof snapshot.prevDailyBar?.t === "string" && Number.isFinite(Date.parse(snapshot.prevDailyBar.t)) && Date.parse(snapshot.prevDailyBar.t) < Date.parse(trade.t) ? snapshot.prevDailyBar.t : null,
      changePercent: previousClose === null ? null : (trade.p / previousClose - 1) * 100,
    };
  }
  return quotes;
}

export function parseMarketSymbols(value: string | null): string[] | null {
  if (!value) return null;
  const symbols = [...new Set(value.split(",").map((item) => item.trim().toUpperCase()).filter(Boolean))];
  if (!symbols.length || symbols.length > 30 || symbols.some((symbol) => !/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol))) return null;
  return symbols;
}

export async function getAlpacaSnapshots(symbols: string[]): Promise<Record<string, AlpacaQuote>> {
  const key = process.env.ALPACA_API_KEY;
  const secret = process.env.ALPACA_API_SECRET;
  if (!key || !secret) throw new Error("Market data is not configured. Add ALPACA_API_KEY and ALPACA_API_SECRET on the server.");
  const url = new URL("https://data.alpaca.markets/v2/stocks/snapshots");
  url.searchParams.set("symbols", symbols.join(","));
  url.searchParams.set("feed", "iex");
  const response = await fetch(url, {
    headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403
    ? "Alpaca rejected the market-data credentials or IEX feed access."
    : "Alpaca market-data request failed (" + response.status + ").");
  const payload = await response.json() as SnapshotPayload;
  return normalizeAlpacaSnapshots(payload);
}
