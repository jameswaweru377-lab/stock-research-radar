export function summarizeSectors(stocks: ReadonlyArray<{ sector: string }>) {
  const counts = new Map<string, number>();
  for (const { sector } of stocks) counts.set(sector, (counts.get(sector) ?? 0) + 1);
  return [...counts]
    .sort(([first, a], [second, b]) => b - a || first.localeCompare(second))
    .map(([sector, count]) => ({ sector, count, share: count / stocks.length * 100 }));
}

export type QuoteSnapshot = {
  quotes: { symbol: string; price: number; asOf: string }[];
  retrievedAt: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export function readQuoteSnapshot(payload: unknown, symbols: readonly string[]): QuoteSnapshot | null {
  if (!isRecord(payload) || payload.status !== "ok" || payload.source !== "Alpaca IEX" ||
    payload.feed !== "IEX" || !isTimestamp(payload.retrievedAt) || !isRecord(payload.quotes)) return null;
  const quotes = [...new Set(symbols)].flatMap(symbol => {
    const quote = (payload.quotes as Record<string, unknown>)[symbol];
    if (!isRecord(quote) || quote.symbol !== symbol ||
        typeof quote.price !== "number" || !Number.isFinite(quote.price) || quote.price <= 0 || !isTimestamp(quote.asOf)) return [];
    return [{ symbol, price: quote.price, asOf: quote.asOf }];
  });
  return { quotes, retrievedAt: payload.retrievedAt };
}
