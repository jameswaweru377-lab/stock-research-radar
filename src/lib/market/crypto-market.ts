import { aggregateTrades, parseBars, positive, type ChartBar, type ChartTrade, type ChartQuote } from "./chart-intervals";

export const cryptoPairs = [
  { symbol: "BTC/USD", name: "Bitcoin" }, { symbol: "ETH/USD", name: "Ethereum" },
  { symbol: "SOL/USD", name: "Solana" }, { symbol: "AVAX/USD", name: "Avalanche" },
] as const;
export type CryptoPair = typeof cryptoPairs[number]["symbol"];
export const cryptoIntervals = ["1T", "1s", "2s", "5s", "10s", "15s", "1m", "5m", "15m", "1h", "4h", "1d", "1w", "1mo"] as const;
export type CryptoInterval = typeof cryptoIntervals[number];
export const validCryptoPair = (v: string): v is CryptoPair => cryptoPairs.some(p => p.symbol === v);
export const cryptoChartHref = (pair: CryptoPair) => "/chart/crypto/" + pair.replace("/", "-");
export const cryptoOverviewHref = (pair: CryptoPair) => "/crypto/" + pair.replace("/", "-");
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
  utcDay?: {volume:number;high:number;low:number};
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
  chart: { symbol: CryptoPair; interval: CryptoInterval; bars: ChartBar[]; bounded: boolean; asOf: string | null; error: string | null; trades?: ChartTrade[]; quotes?: ChartQuote[]; through?: number };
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
    const day = obj(row?.dailyBar);
    const utcDay=day&&validStamp(day.t,now)&&Date.parse(day.t)===quoteDay*DAY&&positive(day.h)&&positive(day.l)&&day.h>=day.l&&typeof day.v==="number"&&Number.isFinite(day.v)&&day.v>=0?{volume:day.v,high:day.h,low:day.l}:undefined;
    const t = obj(row?.latestTrade);
    const trade = t && positive(t.p) && positive(t.s) && validStamp(t.t, now) ? { price: t.p, size: t.s, asOf: t.t } : null;
    return [{symbol, bid: q.bp, ask: q.ap, midpoint, asOf: q.t, status,
      changePercent: change !== null && Number.isFinite(change) ? change : null,
      previousClose, previousCloseAsOf: previousClose !== null ? new Date(priorTime).toISOString() : null, trade, ...(utcDay?{utcDay}:{})}];
  });
}

export const longCryptoInterval=(interval:CryptoInterval)=>["4h","1d","1w","1mo"].includes(interval);
export const cryptoBarLimit=(interval:CryptoInterval)=>longCryptoInterval(interval)?400:120;
export const cryptoTimeframe=(interval:CryptoInterval)=>interval==="1mo"?"1Month":interval==="1w"?"1Week":interval==="1d"?"1Day":interval.endsWith("h")?interval.slice(0,-1)+"Hour":interval.slice(0,-1)+"Min";
/** For multi-day bars the provider remains authoritative; never synthesize an
 * unfinished week/month by merging a handful of streamed observations. */
export function completedCryptoBoundary(interval:CryptoInterval,now:number){
 const date=new Date(now);
 if(interval==="1mo")return Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),1)-1;
 if(interval==="1w")return Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()-(date.getUTCDay()+6)%7)-1;
 if(interval==="1d")return Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())-1;
 return Math.floor(now/60_000)*60_000-1;
}
export function cryptoChartWindow(interval: CryptoInterval, now: number) {
  const seconds = interval.endsWith("s") ? Number(interval.slice(0,-1)) : 0;
  const minutes = interval==="1mo"?365*12*1440:interval==="1w"?366*5*1440:interval==="1d"?370*1440:interval==="4h"?32*1440:seconds ? Math.max(15,seconds*2) : isFastCryptoInterval(interval) ? 15 : interval === "1h" ? 120 * 60 : Number(interval.slice(0, -1)) * 120;
  return {start: new Date(now - minutes * MINUTE).toISOString(), end: new Date(now).toISOString()};
}

/** Normalize Alpaca's historical bid/ask updates for second-level midpoint candles. */
export function normalizeCryptoQuotes(payload:unknown,symbol:CryptoPair,interval:CryptoInterval,now:number):{quotes:ChartQuote[];bounded:boolean}{
  const raw=obj(payload),items=obj(raw?.quotes)?.[symbol],start=Date.parse(cryptoChartWindow(interval,now).start);
  const seen=new Set<string>();
  const quotes:ChartQuote[]=[];
  if(Array.isArray(items))for(const value of items){
    const row=obj(value);
    if(!row||!validStamp(row.t,now)||Date.parse(row.t)<start||!positive(row.bp)||!positive(row.ap)||row.ap<row.bp)continue;
    const quote={t:row.t,bp:row.bp,ap:row.ap},key=quote.t+"|"+quote.bp+"|"+quote.ap;
    if(seen.has(key))continue;
    seen.add(key);quotes.push(quote);
  }
  quotes.sort((a,b)=>Date.parse(a.t)-Date.parse(b.t)||a.t.localeCompare(b.t));
  const bounded=Boolean(raw?.next_page_token)||quotes.length>10_000;
  return {quotes:quotes.slice(-10_000),bounded};
}

/** Build second-level OHLC from actual bid/ask midpoint updates.
 * Trade volume remains a separate, independently aggregated executed-trade measure. */
export function aggregateQuoteBars(quotes:ChartQuote[],trades:ChartTrade[],interval:CryptoInterval,now=Date.now()):ChartBar[]{
  if(!interval.endsWith("s")||!validCryptoInterval(interval)||!Number.isFinite(now))return [];
  const seconds=Number(interval.slice(0,-1)),step=seconds*1000;
  const uniqueQuotes=new Map<string,ChartQuote>();
  for(const quote of quotes){
    if(!validStamp(quote.t,now)||!positive(quote.bp)||!positive(quote.ap)||quote.ap<quote.bp)continue;
    const key=quote.t+"|"+quote.bp+"|"+quote.ap;uniqueQuotes.set(key,quote);
  }
  const ordered=[...uniqueQuotes.values()].sort((a,b)=>Date.parse(a.t)-Date.parse(b.t)||a.t.localeCompare(b.t));
  const grouped=new Map<number,ChartBar>();
  for(const quote of ordered){
    const at=Date.parse(quote.t),bucket=Math.floor(at/step)*step,midpoint=quote.bp/2+quote.ap/2;
    const bar=grouped.get(bucket);
    if(!bar)grouped.set(bucket,{timestamp:new Date(bucket).toISOString(),open:midpoint,high:midpoint,low:midpoint,close:midpoint,volume:0,quoteUpdates:1});
    else{bar.high=Math.max(bar.high,midpoint);bar.low=Math.min(bar.low,midpoint);bar.close=midpoint;bar.quoteUpdates=(bar.quoteUpdates??0)+1;}
  }
  const volumeByBucket=new Map<number,number>(),uniqueTrades=new Map<string,ChartTrade>();
  for(const trade of trades){
    if(!validStamp(trade.t,now)||!positive(trade.p)||!positive(trade.s))continue;
    const stamp=trade.t.replace(/(?:\.(\d+))?Z$/,(_,fraction:string|undefined)=>"."+((fraction??"").padEnd(9,"0"))+"Z");
    uniqueTrades.set(stamp+"|"+trade.p+"|"+trade.s,{...trade,t:stamp});
  }
  for(const trade of uniqueTrades.values()){
    const bucket=Math.floor(Date.parse(trade.t)/step)*step;
    if(grouped.has(bucket))volumeByBucket.set(bucket,(volumeByBucket.get(bucket)??0)+trade.s);
  }
  for(const [bucket,bar] of grouped)bar.volume=volumeByBucket.get(bucket)??0;
  return [...grouped.values()].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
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
      if (time < start || time > now || (["1d","1w","1mo"].includes(interval)&&time>completedCryptoBoundary(interval,now)) || seen.has(time)) return false;
      seen.add(time);
      return true;
    });
  }
  const limit=cryptoBarLimit(interval);
  return {bars: bars.slice(-limit), ...(trades ? {trades} : {}), bounded: Boolean(raw?.next_page_token) || bars.length > limit, asOf: bars.at(-1)?.timestamp ?? null};
}

// Merge the historical trade window with stream/snapshot observations by exact trade identity.
// For slower intervals, REST bars cover only through the requested closed-minute boundary.
export function liveCryptoBars(interval: CryptoInterval, base: ChartBar[], historical: ChartTrade[],
  observed: ChartTrade[], now: number, through = 0, historicalQuotes:ChartQuote[] = [], observedQuotes:ChartQuote[] = []): ChartBar[] {
  const trades = new Map<string, ChartTrade>();
  const start = Date.parse(cryptoChartWindow(interval, now).start);
  for (const t of [...historical, ...observed]) {
    if (!validStamp(t.t, now) || Date.parse(t.t) < start || !positive(t.p) || !positive(t.s)) continue;
    // Normalize RFC3339 fractional-second formatting without dropping submillisecond precision.
    const stamp = t.t.replace(/(?:\.(\d+))?Z$/, (_, fraction: string | undefined) => "." + (fraction ?? "").padEnd(9, "0") + "Z");
    trades.set(stamp+"|"+t.p+"|"+t.s, {...t,t:stamp});
  }
  const sorted = [...trades.values()].sort((a,b)=>a.t.localeCompare(b.t));
  if(interval.endsWith("s")){
    const recentQuotes=[...historicalQuotes,...observedQuotes].filter(q=>validStamp(q.t,now)&&Date.parse(q.t)>=start);
    const quoteBars=aggregateQuoteBars(recentQuotes,sorted,interval,now);
    if(quoteBars.length)return quoteBars.slice(-120);
  }
  if (isFastCryptoInterval(interval)) return sorted.length ? aggregateTrades(sorted,interval).slice(-120) : base;
  if(interval==="1d"||interval==="1w"||interval==="1mo")return base;
  const step = interval.endsWith("h") ? Number(interval.slice(0,-1))*60*MINUTE : Number(interval.slice(0,-1)) * MINUTE;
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
      existing.close=trade.p; if(existing.vwap!==undefined)existing.vwap=(existing.vwap*existing.volume+trade.p*trade.s)/(existing.volume+trade.s); existing.volume+=trade.s;
    } else {
      merged.set(bucket,{timestamp:new Date(bucket).toISOString(),open:trade.p,high:trade.p,low:trade.p,close:trade.p,volume:trade.s,vwap:trade.p});
    }
  }
  return [...merged.values()].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp)).slice(-cryptoBarLimit(interval));
}
