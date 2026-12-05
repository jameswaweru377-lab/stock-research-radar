import { marketSessionDate, marketSessionOpen, marketSessionState, marketSessionTradingDate } from "../studio/market-session";
import { fetchWithoutRedirect } from "../fetch-without-redirect";

export type AlpacaObservationSession = "regular" | "pre-market" | "after-hours" | "overnight" | "outside";
export type AlpacaDataFeed="iex"|"delayed_sip"|"overnight"|"boats";
type ObservationStatus = "current" | "stale";
type Observation = { asOf: string; session: AlpacaObservationSession; status: ObservationStatus };
export type AlpacaSnapshotBar = {
  asOf: string; // Provider interval start, not the most recent component trade timestamp.
  session: AlpacaObservationSession | "daily aggregate";
  status: ObservationStatus | "partial" | "historical";
  open: number; high: number; low: number; close: number;
  volume: number | null; vwap: number | null; tradeCount: number | null;
};
export type AlpacaMarketEvidence = {
  source: "Alpaca IEX snapshot" | "Alpaca delayed SIP snapshot" | "Alpaca overnight indicative snapshot";
  feed: "IEX" | "delayed_sip" | "overnight";
  currency: "USD";
  adjustmentMethod: "raw";
  retrievedAt: string;
  latestTrade: Observation & { price: number; size: number | null };
  latestQuote: (Observation & {
    bid: number | null; ask: number | null;
    bidSize: number | null; askSize: number | null; sizeUnit: "shares" | "round lots";
    spread: number | null; spreadPercent: number | null;
  }) | null;
  minuteBar: AlpacaSnapshotBar | null;
  dailyBar: AlpacaSnapshotBar | null;
  previousDailyBar: AlpacaSnapshotBar | null;
};
export type AlpacaQuote = {
  symbol: string;
  price: number;
  asOf: string;
  previousClose: number | null;
  previousCloseAsOf?: string | null;
  changePercent: number | null;
  priceKind?: "last-trade" | "indicative-midpoint";
  marketEvidence?: AlpacaMarketEvidence;
};

const symbolPattern = /^[A-Z][A-Z0-9.-]{0,9}$/;
const stampPattern = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const MAX_AGE = 15 * 60_000;
const EXTENDED_MAX_AGE=20*60_000;
const nyClock = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const record = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const count = (v: unknown): number | null => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
const finite = (v: number): number | null => Number.isFinite(v) ? v : null;
function stamp(v: unknown, now: Date): v is string {
  if (typeof v !== "string" || !stampPattern.test(v) || !Number.isFinite(Date.parse(v)) || !Number.isFinite(now.valueOf()) || Date.parse(v) > now.valueOf()) return false;
  const day = new Date(v.slice(0, 10) + "T00:00:00Z");
  return Number.isFinite(day.valueOf()) && day.toISOString().slice(0, 10) === v.slice(0, 10);
}
function observedSession(instant:Date):AlpacaObservationSession{const state=marketSessionState(instant);return state==="closed"?"outside":state;}
function observation(asOf:string,now:Date,maxAge=MAX_AGE):Observation{const instant=new Date(asOf),session=observedSession(instant);const current=session!=="outside"&&observedSession(now)===session&&marketSessionTradingDate(instant)===marketSessionTradingDate(now)&&now.valueOf()-instant.valueOf()<=maxAge;return {asOf,session,status:current?"current":"stale"};}
function normalizeQuote(raw:unknown,now:Date,maxAge=MAX_AGE):AlpacaMarketEvidence["latestQuote"]{
  const q = record(raw);
  if (!q || !stamp(q.t, now)) return null;
  const bid = positive(q.bp) ? q.bp : null;
  const ask = positive(q.ap) ? q.ap : null;
  if (bid === null && ask === null) return null;
  const spread = bid !== null && ask !== null && ask >= bid ? finite(ask - bid) : null;
  const midpoint = bid !== null && ask !== null ? bid / 2 + ask / 2 : null;
  // Alpaca changed the stock quote-size unit on 2025-11-03. No assumed lot size.
  const sizeUnit = (marketSessionDate(new Date(q.t)) ?? "") >= "2025-11-03" ? "shares" : "round lots";
  return {
    ...observation(q.t,now,maxAge),bid,ask,sizeUnit,
    bidSize: bid !== null ? count(q.bs) : null, askSize: ask !== null ? count(q.as) : null,
    spread, spreadPercent: spread !== null && midpoint !== null ? finite(spread / midpoint * 100) : null,
  };
}
function normalizeBar(raw:unknown,now:Date,kind:"minute"|"daily",maxAge=MAX_AGE):AlpacaSnapshotBar|null{
  const bar = record(raw);
  if (!bar || !stamp(bar.t, now) || !positive(bar.o) || !positive(bar.h) || !positive(bar.l) || !positive(bar.c) ||
    bar.h < Math.max(bar.o, bar.l, bar.c) || bar.l > Math.min(bar.o, bar.h, bar.c)) return null;
  const instant = new Date(bar.t);
  const date = marketSessionDate(instant);
  const clock = nyClock.format(instant);
  if (instant.getMilliseconds() !== 0 || !clock.endsWith(":00") || !date) return null;
  if (kind === "daily" && (clock !== "00:00:00" || !marketSessionOpen(new Date(date + "T16:00:00Z")))) return null;
  const obs=observation(bar.t,now,maxAge);
  return {
    ...obs,
    session: kind === "daily" ? "daily aggregate" : obs.session,
    status: kind === "daily" ? (date === marketSessionDate(now) ? "partial" : "historical")
      : obs.status === "current" && now.valueOf() - instant.valueOf() < 60_000 ? "partial" : obs.status,
    open: bar.o, high: bar.h, low: bar.l, close: bar.c,
    volume: count(bar.v), vwap: positive(bar.vw) ? bar.vw : null, tradeCount: count(bar.n),
  };
}

export function normalizeAlpacaSnapshots(payload:unknown,retrievedAt=new Date(),feed:AlpacaDataFeed="iex"):Record<string,AlpacaQuote>{
  const quotes: Record<string, AlpacaQuote> = {};
  const entries = record(payload);
  if (!entries || !Number.isFinite(retrievedAt.valueOf())) return quotes;
  const maxAge=feed==="iex"?MAX_AGE:EXTENDED_MAX_AGE;
  for (const [rawSymbol, value] of Object.entries(entries)) {
    const symbol = rawSymbol.toUpperCase();
    const snapshot = record(value);
    const trade = record(snapshot?.latestTrade);
    if (!symbolPattern.test(symbol) || !snapshot || (snapshot.symbol !== undefined && snapshot.symbol !== symbol) ||
      (snapshot.currency !== undefined && snapshot.currency !== "USD") || !trade || !positive(trade.p) || !stamp(trade.t, retrievedAt)) continue;
    const latestQuote=normalizeQuote(snapshot.latestQuote,retrievedAt,maxAge);
    const midpoint=feed==="overnight"&&latestQuote?.status==="current"&&latestQuote.bid!==null&&latestQuote.ask!==null&&latestQuote.ask>=latestQuote.bid?latestQuote.bid/2+latestQuote.ask/2:null;
    const indicative=midpoint!==null,price=indicative?midpoint:trade.p,asOf=indicative?latestQuote!.asOf:trade.t as string;
    const prior = record(snapshot.prevDailyBar);
    const dailyBar = normalizeBar(snapshot.dailyBar, retrievedAt, "daily");
    const previousBar = normalizeBar(prior, retrievedAt, "daily");
    const previousBarDate = previousBar ? marketSessionDate(new Date(previousBar.asOf)) : null;
    const referenceDate = marketSessionDate(new Date(dailyBar?.asOf ?? trade.t));
    const previousDailyBar = previousBar && previousBarDate && referenceDate && previousBarDate < referenceDate ? previousBar : null;
    // Legacy price fields remain compatible with existing consumers. The
    // existing session validator requires a real prior-session timestamp.
    // Do not calculate even a legacy move from a contradictory dated bar.
    const priorStamp = feed!=="overnight" && stamp(prior?.t, retrievedAt) && Date.parse(prior.t) < Date.parse(trade.t) &&
      marketSessionDate(new Date(prior.t))! < marketSessionDate(new Date(trade.t))! ? prior.t : null;
    const previousClose = feed!=="overnight" && positive(prior?.c) && (prior?.t === undefined || priorStamp !== null) ? prior.c : null;
    quotes[symbol] = {
      symbol, price, asOf, previousClose, priceKind:indicative?"indicative-midpoint":"last-trade",
      previousCloseAsOf: previousClose !== null ? priorStamp : null,
      changePercent: previousClose !== null ? finite((trade.p / previousClose - 1) * 100) : null,
      marketEvidence: {
        source:feed==="iex"?"Alpaca IEX snapshot":feed==="delayed_sip"?"Alpaca delayed SIP snapshot":"Alpaca overnight indicative snapshot", feed:feed==="iex"?"IEX":feed==="delayed_sip"?"delayed_sip":"overnight", currency:"USD", adjustmentMethod:"raw",
        retrievedAt: retrievedAt.toISOString(),
        latestTrade:{...observation(trade.t,retrievedAt,maxAge),price:trade.p,size:count(trade.s)},
        latestQuote, minuteBar:normalizeBar(snapshot.minuteBar,retrievedAt,"minute",maxAge),dailyBar:normalizeBar(snapshot.dailyBar,retrievedAt,"daily",maxAge),previousDailyBar,
      },
    };
  }
  return quotes;
}

export function parseMarketSymbols(value: string | null): string[] | null {
  if (!value) return null;
  const symbols = [...new Set(value.split(",").map((item) => item.trim().toUpperCase()).filter(Boolean))];
  if (!symbols.length || symbols.length > 30 || symbols.some((symbol) => !symbolPattern.test(symbol))) return null;
  return symbols;
}

export async function getAlpacaSnapshots(symbols: string[]): Promise<Record<string, AlpacaQuote>> {
  const requested = parseMarketSymbols(symbols.join(","));
  if (!requested || requested.length !== new Set(symbols).size || symbols.some(symbol => !symbolPattern.test(symbol))) throw new Error("Invalid market data symbol batch.");
  const key = process.env.ALPACA_API_KEY;
  const secret = process.env.ALPACA_API_SECRET;
  if (!key || !secret) throw new Error("Market data is not configured. Add ALPACA_API_KEY and ALPACA_API_SECRET on the server.");
  const state=marketSessionState(new Date()),preferred:AlpacaDataFeed=state==="overnight"?"overnight":state==="pre-market"||state==="after-hours"||state==="closed"?"delayed_sip":"iex";
  const feeds:AlpacaDataFeed[]=preferred==="overnight"?["overnight","delayed_sip","iex"]:preferred==="delayed_sip"?["delayed_sip","iex"]:["iex","delayed_sip"];
  let lastError:Error|null=null;
  for(const feed of feeds){try{
   const url=new URL("https://data.alpaca.markets/v2/stocks/snapshots");url.searchParams.set("symbols",requested.join(","));url.searchParams.set("feed",feed);url.searchParams.set("currency","USD");
   const response=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},cache:"no-store",signal:AbortSignal.timeout(8000)});
   if(!response.ok)throw new Error("Alpaca "+feed+" market-data request failed ("+response.status+").");
   const payload:unknown=await response.json();if(!record(payload))throw new Error("Invalid Alpaca snapshot response.");
   const quotes=normalizeAlpacaSnapshots(payload,new Date(),feed);
   const filtered=Object.fromEntries(requested.filter(symbol=>Object.hasOwn(quotes,symbol)).map(symbol=>[symbol,quotes[symbol]]));
   if(Object.keys(filtered).length)return filtered;lastError=new Error("No valid "+feed+" snapshots were returned.");
  }catch(error){lastError=error instanceof Error?error:new Error("Alpaca market-data request failed.");}}
  throw lastError??new Error("Alpaca market-data request failed.");
}
