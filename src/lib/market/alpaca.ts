import { marketSessionDate, marketSessionOpen, marketSessionState, marketSessionTradingDate, previousMarketSessionDate } from "../studio/market-session";
import { AlpacaRateLimitError, fetchAlpacaMarketData } from "./alpaca-http";
import {createCompletedCache} from "../server-completed-cache";

export type AlpacaObservationSession = "regular" | "pre-market" | "after-hours" | "overnight" | "outside";
export type AlpacaDataFeed = "iex" | "delayed_sip" | "overnight";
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
  source: "Alpaca IEX snapshot" | "Alpaca consolidated delayed SIP snapshot" | "Alpaca overnight indicative snapshot";
  feed: "IEX" | "delayed_sip" | "overnight";
  currency: "USD";
  adjustmentMethod: "raw";
  retrievedAt: string;
  latestTrade: (Observation & { price: number; size: number | null }) | null;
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
  feed?: AlpacaDataFeed;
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
const EXTENDED_MAX_AGE = 20 * 60_000;
const OVERNIGHT_QUOTE_MAX_AGE = 5 * 60_000;
/** The overnight feed keeps a symbol's last overnight print for weeks; only tonight's prints are a current price. */
const OVERNIGHT_TRADE_MAX_AGE = 9 * 60 * 60_000;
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
function observedSession(instant: Date): AlpacaObservationSession {
  const state=marketSessionState(instant);
  return state==="closed"?"outside":state;
}
function observation(asOf: string, now: Date, maxAge=MAX_AGE): Observation {
  const instant = new Date(asOf);
  const session = observedSession(instant);
  const current = session !== "outside" && observedSession(now) === session &&
    marketSessionTradingDate(instant) === marketSessionTradingDate(now) &&
    now.valueOf() - instant.valueOf() <= maxAge;
  return { asOf, session, status: current ? "current" : "stale" };
}
function normalizeQuote(raw: unknown, now: Date, maxAge=MAX_AGE): AlpacaMarketEvidence["latestQuote"] {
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
    ...observation(q.t, now, maxAge), bid, ask, sizeUnit,
    bidSize: bid !== null ? count(q.bs) : null, askSize: ask !== null ? count(q.as) : null,
    spread, spreadPercent: spread !== null && midpoint !== null ? finite(spread / midpoint * 100) : null,
  };
}
function normalizeBar(raw: unknown, now: Date, kind: "minute" | "daily", maxAge=MAX_AGE): AlpacaSnapshotBar | null {
  const bar = record(raw);
  if (!bar || !stamp(bar.t, now) || !positive(bar.o) || !positive(bar.h) || !positive(bar.l) || !positive(bar.c) ||
    bar.h < Math.max(bar.o, bar.l, bar.c) || bar.l > Math.min(bar.o, bar.h, bar.c)) return null;
  const instant = new Date(bar.t);
  const date = marketSessionDate(instant);
  const clock = nyClock.format(instant);
  if (instant.getMilliseconds() !== 0 || !clock.endsWith(":00") || !date) return null;
  if (kind === "daily" && (clock !== "00:00:00" || !marketSessionOpen(new Date(date + "T16:00:00Z")))) return null;
  const obs = observation(bar.t, now, maxAge);
  return {
    ...obs,
    session: kind === "daily" ? "daily aggregate" : obs.session,
    status: kind === "daily" ? (date === marketSessionDate(now) ? "partial" : "historical")
      : obs.status === "current" && now.valueOf() - instant.valueOf() < 60_000 ? "partial" : obs.status,
    open: bar.o, high: bar.h, low: bar.l, close: bar.c,
    volume: count(bar.v), vwap: positive(bar.vw) ? bar.vw : null, tradeCount: count(bar.n),
  };
}

/** True when one exchange's (IEX's) book sits far from where the stock is trading, for example
 * $290 × $322 while JPM trades at $307. Such a quote says nothing about the real all-exchange spread. */
export function iexQuoteFarFromTrading(quote:AlpacaMarketEvidence["latestQuote"],trade:number|null,minute:AlpacaSnapshotBar|null){
  if(!quote||quote.bid===null||quote.ask===null||quote.spread===null||quote.spreadPercent===null||quote.spreadPercent<=1)return false;
  if(trade!==null&&(trade<quote.bid||trade>quote.ask))return true;
  // Wider than four times the latest minute's trading range, or no minute to compare with.
  return !minute||quote.spread>4*Math.max(minute.high-minute.low,0.01);
}

export function normalizeAlpacaSnapshots(payload: unknown, retrievedAt = new Date(), feed:AlpacaDataFeed="iex"): Record<string, AlpacaQuote> {
  const quotes: Record<string, AlpacaQuote> = {};
  const entries = record(payload);
  if (!entries || !Number.isFinite(retrievedAt.valueOf())) return quotes;
  const tradeAge=feed==="iex"?MAX_AGE:EXTENDED_MAX_AGE;
  const quoteAge=feed==="overnight"?OVERNIGHT_QUOTE_MAX_AGE:tradeAge;
  for (const [rawSymbol, value] of Object.entries(entries)) {
    const symbol = rawSymbol.toUpperCase();
    const snapshot = record(value);
    const trade = record(snapshot?.latestTrade);
    if (!symbolPattern.test(symbol) || !snapshot || (snapshot.symbol !== undefined && snapshot.symbol !== symbol) ||
      (snapshot.currency !== undefined && snapshot.currency !== "USD")) continue;
    const validTrade=Boolean(trade&&positive(trade.p)&&stamp(trade.t,retrievedAt)&&
      (feed!=="overnight"||retrievedAt.valueOf()-Date.parse(trade.t as string)<=OVERNIGHT_TRADE_MAX_AGE));
    const latestQuote=normalizeQuote(snapshot.latestQuote,retrievedAt,quoteAge);
    const quoteNewerThanTrade=!validTrade||Date.parse(latestQuote?.asOf??"")>=Date.parse(trade!.t as string);
    // During regular hours a delayed consolidated trade is a real print; keep the bid/ask midpoint for extended and overnight hours.
    const midpoint=feed!=="iex"&&!(validTrade&&marketSessionState(retrievedAt)==="regular")&&latestQuote?.status==="current"&&quoteNewerThanTrade&&latestQuote.bid!==null&&latestQuote.ask!==null&&latestQuote.ask>=latestQuote.bid
      ?latestQuote.bid/2+latestQuote.ask/2:null;
    if(!validTrade&&midpoint===null)continue;
    const indicative=midpoint!==null;
    const price=indicative?midpoint!:trade!.p as number;
    const asOf=indicative?latestQuote!.asOf:trade!.t as string;
    const prior = record(snapshot.prevDailyBar);
    const dailyBar = normalizeBar(snapshot.dailyBar, retrievedAt, "daily",tradeAge);
    const previousBar = normalizeBar(prior, retrievedAt, "daily",tradeAge);
    const previousBarDate = previousBar ? marketSessionDate(new Date(previousBar.asOf)) : null;
    const referenceDate = marketSessionDate(new Date(dailyBar?.asOf ?? asOf));
    const previousDailyBar = previousBar && previousBarDate && referenceDate && previousBarDate < referenceDate ? previousBar : null;
    const priorStamp = feed!=="overnight"&&stamp(prior?.t, retrievedAt) && Date.parse(prior.t) < Date.parse(asOf) &&
      marketSessionDate(new Date(prior.t))! < (marketSessionDate(new Date(asOf))??"") ? prior.t : null;
    const previousClose = feed==="overnight" ? dailyBar?.close??null :
      positive(prior?.c) && priorStamp !== null ? prior.c : null;
    const previousCloseAsOf = previousClose===null?null:feed==="overnight"?dailyBar?.asOf??null:priorStamp;
    const minuteBar = normalizeBar(snapshot.minuteBar, retrievedAt, "minute",tradeAge);
    const source=feed==="iex"?"Alpaca IEX snapshot":feed==="delayed_sip"?"Alpaca consolidated delayed SIP snapshot":"Alpaca overnight indicative snapshot";
    quotes[symbol] = {
      symbol, price, asOf, previousClose, feed, priceKind:indicative?"indicative-midpoint":"last-trade",
      previousCloseAsOf,
      changePercent: previousClose !== null ? finite((price / previousClose - 1) * 100) : null,
      marketEvidence: {
        source, feed:feed==="iex"?"IEX":feed, currency: "USD", adjustmentMethod: "raw",
        retrievedAt: retrievedAt.toISOString(),
        latestTrade: validTrade ? { ...observation(trade!.t as string, retrievedAt,tradeAge), price: trade!.p as number, size: count(trade!.s) } : null,
        latestQuote: feed==="iex"&&iexQuoteFarFromTrading(latestQuote,validTrade?trade!.p as number:null,minuteBar)?null:latestQuote,
        minuteBar,
        dailyBar, previousDailyBar,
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

/** True when the quote is a trade from today's regular session measured against the session right before it. */
export function tradedThisSession(quote: AlpacaQuote | undefined, now: Date): boolean {
  if (!quote || quote.priceKind === "indicative-midpoint" || !quote.previousCloseAsOf) return false;
  const today = marketSessionDate(now);
  return marketSessionTradingDate(new Date(quote.asOf)) === today && marketSessionState(new Date(quote.asOf)) === "regular" &&
    marketSessionDate(new Date(quote.previousCloseAsOf)) === previousMarketSessionDate(now);
}

// Reuse only completed, validated observations for two seconds. A large internal
// batch and a detail-card read may overlap; feed, account and session never mix.
const snapshotCacheMs=2000;
function newSnapshotScope(key:string,secret:string,session:string){
 return {key,secret,session,fetcher:fetch,cache:createCompletedCache<string,AlpacaQuote>(360)};
}
let snapshotScope:ReturnType<typeof newSnapshotScope>|undefined;
function snapshotCache(key:string,secret:string,now:Date){
 const session=marketSessionDate(now)+":"+marketSessionState(now);
 if(!snapshotScope||snapshotScope.key!==key||snapshotScope.secret!==secret||
    snapshotScope.session!==session||snapshotScope.fetcher!==fetch) snapshotScope=newSnapshotScope(key,secret,session);
 return snapshotScope.cache;
}

async function fetchSnapshots(symbols: string[], feed: AlpacaDataFeed, key: string, secret: string, forceProvider=false): Promise<Record<string, AlpacaQuote>> {
  const now=new Date(),cache=snapshotCache(key,secret,now),quotes:Record<string,AlpacaQuote>={};
  const missing=symbols.filter(symbol=>{
    const hit=forceProvider?undefined:cache.get(feed+":"+symbol,now.valueOf())?.value;
    if(!hit||Date.parse(hit.marketEvidence?.retrievedAt??"")>now.valueOf())return true;
    quotes[symbol]=hit;
    return false;
  });
  if(!missing.length)return quotes;
  const url = new URL("https://data.alpaca.markets/v2/stocks/snapshots");
  url.searchParams.set("symbols", missing.join(","));
  url.searchParams.set("feed", feed);
  url.searchParams.set("currency", "USD");
  const response = await fetchAlpacaMarketData(url, {
    headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" },
    cache: "no-store", signal: AbortSignal.timeout(8000),
  },key);
  if (!response.ok) {
    await response.body?.cancel().catch(()=>{});
    throw new Error(response.status === 401 || response.status === 403
      ? "Alpaca rejected the "+feed+" market-data feed or account entitlement."
      : "Alpaca market-data request failed (" + response.status + ").");
  }
  const payload: unknown = await response.json(),retrievedAt=new Date();
  if (!record(payload)) throw new Error("Invalid Alpaca snapshot response.");
  const found=normalizeAlpacaSnapshots(payload,retrievedAt,feed);
  for(const symbol of missing){
    if(!Object.hasOwn(found,symbol))continue;
    quotes[symbol]=found[symbol];
    cache.set(feed+":"+symbol,found[symbol],snapshotCacheMs,retrievedAt.valueOf());
  }
  return quotes;
}

export async function getAlpacaSnapshots(symbols: string[], requestedFeed?: "iex" | "delayed_sip", options?:{forceProvider?:boolean}): Promise<Record<string, AlpacaQuote>> {
  return (await readAlpacaSnapshots(symbols, requestedFeed,options)).quotes;
}

/** The server-owned Strong list gets one IEX batch and at most one SIP fallback.
 * The publicly callable arbitrary-symbol quote batch remains capped at 30. */
export async function getAlpacaRegularSnapshotBatch(symbols: string[]): Promise<Record<string, AlpacaQuote>> {
  const requested = [...new Set(symbols)];
  if (!requested.length || requested.length > 300 || requested.some(symbol => !symbolPattern.test(symbol))) throw new Error("Invalid internal market data symbol batch.");
  if (!marketSessionOpen(new Date())) return {};
  const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
  if (!key || !secret) throw new Error("Market data is not configured.");
  const valid=(quote:AlpacaQuote|undefined,now:Date,maxAge:number)=>!!quote&&quote.previousClose!==null&&
    tradedThisSession(quote,now)&&now.valueOf()-Date.parse(quote.asOf)>=0&&now.valueOf()-Date.parse(quote.asOf)<=maxAge;
  const safeFetch=async(list:string[],feed:"iex"|"delayed_sip")=>{
    try{return await fetchSnapshots(list,feed,key,secret);}
    catch(error){
      if(error instanceof AlpacaRateLimitError||error instanceof Error&&/redirect|\(429\)/i.test(error.message))throw error;
      return {} as Record<string,AlpacaQuote>;
    }
  };
  const first=await safeFetch(requested,"iex"),now=new Date();
  const quotes=Object.fromEntries(requested.filter(s=>valid(first[s],now,MAX_AGE)).map(s=>[s,first[s]]));
  const missing=requested.filter(s=>!Object.hasOwn(quotes,s));
  if(!missing.length||!marketSessionOpen(now))return quotes;
  const fallback=await safeFetch(missing,"delayed_sip"),done=new Date();
  for(const symbol of missing)if(valid(fallback[symbol],done,EXTENDED_MAX_AGE))quotes[symbol]=fallback[symbol];
  return quotes;
}

/** Quotes plus whether the live IEX request failed during regular hours (after one retry), so a page can ask again soon. */
export async function readAlpacaSnapshots(symbols: string[], requestedFeed?: "iex" | "delayed_sip", options?:{forceProvider?:boolean}): Promise<{ quotes: Record<string, AlpacaQuote>; liveFeedFailed: boolean }> {
  const requested = parseMarketSymbols(symbols.join(","));
  if (!requested || requested.length !== new Set(symbols).size || symbols.some(symbol => !symbolPattern.test(symbol))) throw new Error("Invalid market data symbol batch.");
  const key = process.env.ALPACA_API_KEY;
  const secret = process.env.ALPACA_API_SECRET;
  if (!key || !secret) throw new Error("Market data is not configured. Add ALPACA_API_KEY and ALPACA_API_SECRET on the server.");
  const state=marketSessionState(new Date());
  const feeds:AlpacaDataFeed[]=requestedFeed?[requestedFeed]:state==="regular"?["iex"]:state==="overnight"?["overnight","delayed_sip","iex"]:["delayed_sip","iex"];
  const quotes:Record<string,AlpacaQuote>={};
  let remaining=requested.slice(),lastError:Error|null=null,liveFeedFailed=false;
  for(const feed of feeds){
    if(!remaining.length)break;
    try{
      let found:Record<string,AlpacaQuote>;
      if(state==="regular"&&!requestedFeed){
        // One quick retry: a single failed live request would otherwise put every stock on the delayed price.
        try{found=await fetchSnapshots(remaining,feed,key,secret,options?.forceProvider);}
        catch(error){
          if(error instanceof Error&&error.message.toLowerCase().includes("redirect"))throw error;
          if(error instanceof AlpacaRateLimitError){liveFeedFailed=true;throw error;}
          try{found=await fetchSnapshots(remaining,feed,key,secret,options?.forceProvider);}catch(again){liveFeedFailed=true;throw again;}
        }
      }else found=await fetchSnapshots(remaining,feed,key,secret,options?.forceProvider);
      for(const [symbol,quote] of Object.entries(found))if(remaining.includes(symbol))quotes[symbol]=quote;
      remaining=remaining.filter(symbol=>!Object.hasOwn(quotes,symbol));
    }catch(error){
      lastError=error instanceof Error?error:new Error("Alpaca market-data request failed.");
      if(lastError.message.toLowerCase().includes("redirect"))throw lastError;
    }
  }
  // IEX is one exchange: a thinly traded stock can go a whole session without a trade there, leaving an
  // earlier session's price. Those stocks alone get the 15-minute-delayed consolidated price, when it has a trade today.
  const now=new Date(),behind=state==="regular"&&!requestedFeed?requested.filter(symbol=>!tradedThisSession(quotes[symbol],now)):[];
  if(behind.length){
    try{
      const found=await fetchSnapshots(behind,"delayed_sip",key,secret,options?.forceProvider);
      for(const symbol of behind){const quote=found[symbol];if(quote&&(!quotes[symbol]||tradedThisSession(quote,new Date())))quotes[symbol]=quote;}
    }catch(error){
      lastError=error instanceof Error?error:new Error("Alpaca market-data request failed.");
      if(lastError.message.toLowerCase().includes("redirect"))throw lastError;
    }
  }
  if(!Object.keys(quotes).length&&lastError)throw lastError;
  return { quotes: Object.fromEntries(requested.filter(symbol => Object.hasOwn(quotes, symbol)).map(symbol => [symbol, quotes[symbol]])), liveFeedFailed };
}
