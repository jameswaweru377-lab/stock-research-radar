import { aggregateTrades, parseBars, positive, type ChartBar, type ChartTrade } from "./chart-intervals";

export const cryptoPairs = [
  { symbol: "BTC/USD", name: "Bitcoin" }, { symbol: "ETH/USD", name: "Ethereum" },
  { symbol: "SOL/USD", name: "Solana" }, { symbol: "AVAX/USD", name: "Avalanche" },
] as const;
export type CryptoPair = typeof cryptoPairs[number]["symbol"];
export const cryptoIntervals = ["1T", "1s", "2s", "5s", "10s", "15s", "1m", "5m", "15m", "1h"] as const;
export type CryptoInterval = typeof cryptoIntervals[number];
export const validCryptoPair = (v: string): v is CryptoPair => cryptoPairs.some(p => p.symbol === v);
export const cryptoChartHref = (pair: CryptoPair) => "/chart/crypto/" + pair.replace("/", "-");
export const cryptoPairFromSlug = (slug: string): CryptoPair | null => cryptoPairs.find(p => p.symbol.replace("/", "-") === slug.toUpperCase())?.symbol ?? null;
export const validCryptoInterval = (v: string): v is CryptoInterval => (cryptoIntervals as readonly string[]).includes(v);
export const isFastCryptoInterval = (v: CryptoInterval) => v.endsWith("s") || v === "1T";
export const cryptoSource = "Alpaca US crypto";
export const cryptoQuoteMaxAgeMs = 120_000;
export function isFreshCryptoStreamObservation(observedAt:number|null, now:number, maxAgeMs=30_000):boolean {
  return observedAt!==null&&observedAt<=now&&now-observedAt<=maxAgeMs;
}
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
export type DisplayCryptoQuote = {bid:number;ask:number;asOf:string;source:"stream"|"snapshot"};

/** Select the freshest valid top-of-book quote without replacing it with a slower snapshot. */
export function selectLatestCryptoQuote(streamQuote:{t:string;bp:number;ap:number}|null,snapshot:Pick<CryptoQuote,"bid"|"ask"|"asOf">|null):DisplayCryptoQuote|null{
  const streamTime=streamQuote?Date.parse(streamQuote.t):NaN;
  const snapshotTime=snapshot?Date.parse(snapshot.asOf):NaN;
  const streamValid=!!streamQuote&&Number.isFinite(streamTime)&&positive(streamQuote.bp)&&positive(streamQuote.ap)&&streamQuote.ap>=streamQuote.bp;
  const snapshotValid=!!snapshot&&Number.isFinite(snapshotTime)&&positive(snapshot.bid)&&positive(snapshot.ask)&&snapshot.ask>=snapshot.bid;
  if(streamValid&&(!snapshotValid||streamTime>=snapshotTime))return {bid:streamQuote.bp,ask:streamQuote.ap,asOf:streamQuote.t,source:"stream"};
  if(snapshotValid&&snapshot)return {bid:snapshot.bid,ask:snapshot.ask,asOf:snapshot.asOf,source:"snapshot"};
  return null;
}
export type CryptoReading = {
  status: "ok" | "partial" | "unavailable"; source: string; retrievedAt: string;
  adjustmentMethod: "raw"; quotes: CryptoQuote[]; quoteError: string | null;
  chart: { symbol: CryptoPair; interval: CryptoInterval; bars: ChartBar[]; bounded: boolean; asOf: string | null; error: string | null; trades?: ChartTrade[]; through?: number };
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

export function normalizeCryptoChart(payload: unknown, symbol: CryptoPair, interval: CryptoInterval, now: number): Pick<CryptoReading["chart"], "bars" | "bounded" | "asOf" | "trades"> {
  const raw = obj(payload);
  const fast = isFastCryptoInterval(interval);
  const items = obj(raw?.[fast ? "trades" : "bars"])?.[symbol];
  const start = Date.parse(cryptoChartWindow(interval, now).start);
  let bars: ChartBar[];
  let trades: ChartTrade[] | undefined;
  if (fast) {
    trades = Array.isArray(items) ? items.flatMap(v => {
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
  return {bars: bars.slice(-120), ...(trades ? {trades} : {}), bounded: Boolean(raw?.next_page_token) || bars.length > 120, asOf: bars.at(-1)?.timestamp ?? null};
}

// Merge the historical trade window with stream/snapshot observations by exact trade identity.
// For slower intervals, REST bars cover only through the requested closed-minute boundary.
export function liveCryptoBars(interval: CryptoInterval, base: ChartBar[], historical: ChartTrade[],
  observed: ChartTrade[], now: number, through = 0): ChartBar[] {
  const trades = new Map<string, ChartTrade>();
  const start = Date.parse(cryptoChartWindow(interval, now).start);
  for (const t of [...historical, ...observed]) {
    if (!validStamp(t.t, now) || Date.parse(t.t) < start || !positive(t.p) || !positive(t.s)) continue;
    // Normalize RFC3339 fractional-second formatting without dropping submillisecond precision.
    const stamp = t.t.replace(/(?:\.(\d+))?Z$/, (_, fraction: string | undefined) => "." + (fraction ?? "").padEnd(9, "0") + "Z");
    trades.set(stamp+"|"+t.p+"|"+t.s, {...t,t:stamp});
  }
  const sorted = [...trades.values()].sort((a,b)=>a.t.localeCompare(b.t));
  if (isFastCryptoInterval(interval)) return sorted.length ? aggregateTrades(sorted,interval).slice(-120) : base;
  const step = interval === "1h" ? 60 * MINUTE : Number(interval.slice(0,-1)) * MINUTE;
  const merged = new Map(base.map(b=>[Date.parse(b.timestamp),{...b}]));
  const coveredBuckets = new Set(merged.keys());
  const lastBase = base.at(-1);
  for (const trade of sorted) {
    const at = Date.parse(trade.t), bucket = Math.floor(at/step)*step;
    if (lastBase && bucket < Date.parse(lastBase.timestamp)) continue;
    const existing = merged.get(bucket);
    // The historical provider already accounts for observations through this cutoff.
    if (existing && coveredBuckets.has(bucket) && at <= through) continue;
    if (existing) {
      existing.high=Math.max(existing.high,trade.p); existing.low=Math.min(existing.low,trade.p);
      existing.close=trade.p; existing.volume+=trade.s;
    } else {
      merged.set(bucket,{timestamp:new Date(bucket).toISOString(),open:trade.p,high:trade.p,low:trade.p,close:trade.p,volume:trade.s});
    }
  }
  return [...merged.values()].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp)).slice(-120);
}
