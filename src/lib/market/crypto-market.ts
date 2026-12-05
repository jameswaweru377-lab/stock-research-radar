import { aggregateTrades, parseBars, positive, type ChartBar, type ChartTrade } from "./chart-intervals";

export const cryptoPairs = [
  { symbol: "BTC/USD", name: "Bitcoin" }, { symbol: "ETH/USD", name: "Ethereum" },
  { symbol: "SOL/USD", name: "Solana" }, { symbol: "AVAX/USD", name: "Avalanche" },
] as const;
export type CryptoPair = typeof cryptoPairs[number]["symbol"];
export const cryptoIntervals = ["1T", "1s", "5s", "15s", "1m", "5m", "15m", "1h"] as const;
export type CryptoInterval = typeof cryptoIntervals[number];
export const validCryptoPair = (v: string): v is CryptoPair => cryptoPairs.some(p => p.symbol === v);
export const cryptoChartHref = (pair: CryptoPair) => "/chart/crypto/" + pair.replace("/", "-");
export const cryptoPairFromSlug = (slug: string): CryptoPair | null => cryptoPairs.find(p => p.symbol.replace("/", "-") === slug.toUpperCase())?.symbol ?? null;
export const validCryptoInterval = (v: string): v is CryptoInterval => (cryptoIntervals as readonly string[]).includes(v);
export const isFastCryptoInterval = (v: CryptoInterval) => v.endsWith("s") || v === "1T";
export const cryptoSource = "Alpaca US crypto";
export const cryptoQuoteMaxAgeMs = 120_000;
const MINUTE = 60_000;
const DAY = 86_400_000;
const obj = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
function validStamp(t: unknown, now: number): t is string {
  return typeof t === "string" && Number.isFinite(Date.parse(t)) && Date.parse(t) <= now;
}
export function cryptoObservationStatus(asOf: string, now: number): "current" | "stale" {
  return validStamp(asOf, now) && now - Date.parse(asOf) <= cryptoQuoteMaxAgeMs ? "current" : "stale";
}
export type CryptoQuote = {
  symbol: CryptoPair; bid: number; ask: number; midpoint: number; asOf: string;
  status: "current" | "stale"; changePercent: number | null;
  previousClose: number | null; previousCloseAsOf: string | null;
  trade: { price: number; size: number; asOf: string } | null;
};
export type CryptoReading = {
  status: "ok" | "partial" | "unavailable"; source: string; retrievedAt: string;
  adjustmentMethod: "raw"; quotes: CryptoQuote[]; quoteError: string | null;
  chart: { symbol: CryptoPair; interval: CryptoInterval; bars: ChartBar[]; bounded: boolean; asOf: string | null; error: string | null };
  rateLimited: boolean;
};

export function normalizeCryptoSnapshots(payload: unknown, now: number): CryptoQuote[] {
  const snapshots = obj(obj(payload)?.snapshots);
  if (!snapshots || !Number.isFinite(now)) return [];
  return cryptoPairs.flatMap(({symbol}): CryptoQuote[] => {
    const row = obj(snapshots[symbol]);
    const q = obj(row?.latestQuote);
    if (!q || !positive(q.bp) || !positive(q.ap) || q.ap < q.bp || !validStamp(q.t, now)) return [];
    const midpoint = q.bp / 2 + q.ap / 2;
    const prev = obj(row?.prevDailyBar);
    const quoteDay = Math.floor(Date.parse(q.t) / DAY);
    const priorTime = validStamp(prev?.t, now) ? Date.parse(prev.t) : NaN;
    const priorValid = priorTime === (quoteDay - 1) * DAY && positive(prev?.c);
    const previousClose = priorValid && positive(prev?.c) ? prev.c : null;
    const status = cryptoObservationStatus(q.t, now);
    const change = status === "current" && quoteDay === Math.floor(now / DAY) && previousClose !== null ? (midpoint / previousClose - 1) * 100 : null;
    const t = obj(row?.latestTrade);
    const trade = t && positive(t.p) && positive(t.s) && validStamp(t.t, now) ? { price: t.p, size: t.s, asOf: t.t } : null;
    return [{symbol, bid: q.bp, ask: q.ap, midpoint, asOf: q.t, status,
      changePercent: change !== null && Number.isFinite(change) ? change : null,
      previousClose, previousCloseAsOf: previousClose !== null ? new Date(priorTime).toISOString() : null, trade}];
  });
}

export function cryptoChartWindow(interval: CryptoInterval, now: number) {
  const minutes = isFastCryptoInterval(interval) ? 15 : interval === "1h" ? 120 * 60 : Number(interval.slice(0, -1)) * 120;
  return {start: new Date(now - minutes * MINUTE).toISOString(), end: new Date(now).toISOString()};
}

export function normalizeCryptoChart(payload: unknown, symbol: CryptoPair, interval: CryptoInterval, now: number): Pick<CryptoReading["chart"], "bars" | "bounded" | "asOf"> {
  const raw = obj(payload);
  const fast = isFastCryptoInterval(interval);
  const items = obj(raw?.[fast ? "trades" : "bars"])?.[symbol];
  const start = Date.parse(cryptoChartWindow(interval, now).start);
  let bars: ChartBar[];
  if (fast) {
    const trades: ChartTrade[] = Array.isArray(items) ? items.flatMap(v => {
      const t = obj(v);
      return t && validStamp(t.t, now) && Date.parse(t.t) >= start && positive(t.p) && positive(t.s)
        ? [{t:t.t,p:t.p,s:t.s}] : [];
    }) : [];
    bars = aggregateTrades(trades, interval);
  } else {
    const seen = new Set<number>();
    bars = parseBars(items).filter(b => {
      const time = Date.parse(b.timestamp);
      if (time < start || time > now || seen.has(time)) return false;
      seen.add(time);
      return true;
    });
  }
  return {bars: bars.slice(-120), bounded: Boolean(raw?.next_page_token) || bars.length > 120, asOf: bars.at(-1)?.timestamp ?? null};
}
