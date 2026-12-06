import { unstable_cache } from "next/cache";
import { fetchWithoutRedirect } from "../fetch-without-redirect";
import { cryptoPairs, cryptoSource, cryptoChartWindow, cryptoBarLimit, cryptoTimeframe, completedCryptoBoundary, longCryptoInterval, isFastCryptoInterval, normalizeCryptoSnapshots, normalizeCryptoChart, normalizeCryptoQuotes, type CryptoPair, type CryptoInterval, type CryptoReading } from "./crypto-market";

const base = "https://data.alpaca.markets/v1beta3/crypto/us/";
class CryptoProviderError extends Error {
  constructor(message: string, readonly rateLimited = false) { super(message); }
}
async function provider(path: "snapshots" | "trades" | "quotes" | "bars", params: Record<string,string>, fetcher: typeof fetch) {
  const key = process.env.ALPACA_API_KEY;
  const secret = process.env.ALPACA_API_SECRET;
  if (!key || !secret) throw new CryptoProviderError("Alpaca market data is not configured.");
  const url = new URL(path, base);
  url.search = new URLSearchParams(params).toString();
  const response = await fetchWithoutRedirect(url, {
    headers: {"APCA-API-KEY-ID":key, "APCA-API-SECRET-KEY":secret, Accept:"application/json"},
    signal: AbortSignal.timeout(8000), cache:"no-store",
  }, fetcher);
  if (!response.ok) throw new CryptoProviderError(
    response.status === 429 ? "Alpaca rate limit reached. Refresh paused for one minute." :
    response.status === 401 || response.status === 403 ? "Alpaca rejected crypto data access." : "Alpaca crypto data unavailable.",
    response.status === 429);
  return response.json() as Promise<unknown>;
}
function reason(result: PromiseSettledResult<unknown>, fallback: string) {
  return result.status === "rejected" && result.reason instanceof CryptoProviderError ? result.reason.message : fallback;
}
type QuotePageResult={items:unknown[];bounded:boolean;rateLimited:boolean};
const record=(value:unknown):Record<string,unknown>|null=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;

/** Fetch descending quote pages until the requested history window is covered. */
async function fetchQuotePages(symbol:CryptoPair,start:string,end:string,fetcher:typeof fetch,maxPages=8):Promise<QuotePageResult>{
 const items:unknown[]=[];
 let pageToken:string|undefined,bounded=false,rateLimited=false;
 const startMs=Date.parse(start);
 for(let page=0;page<maxPages;page++){
  let payload:unknown;
  try{
   payload=await provider("quotes",{symbols:symbol,start,end,sort:"desc",limit:"10000",...(pageToken?{page_token:pageToken}:{})},fetcher);
  }catch(error){
   if(!items.length)throw error;
   bounded=true;
   rateLimited=error instanceof CryptoProviderError&&error.rateLimited;
   break;
  }
  const raw=record(payload),rows=record(raw?.quotes)?.[symbol];
  if(Array.isArray(rows))items.push(...rows);
  const next=typeof raw?.next_page_token==="string"&&raw.next_page_token?raw.next_page_token:undefined;
  if(!next){pageToken=undefined;break;}
  const oldest=Array.isArray(rows)?rows.reduce((value,row)=>{
   const stamp=record(row)?.t;
   const time=typeof stamp==="string"?Date.parse(stamp):NaN;
   return Number.isFinite(time)?Math.min(value,time):value;
  },Infinity):Infinity;
  if(oldest<=startMs){bounded=true;pageToken=undefined;break;}
  pageToken=next;
 }
 if(pageToken)bounded=true;
 return {items,bounded,rateLimited};
}

/** The older part of a chart is cached by minute. Recent quotes are fetched
 * separately, so a REST fallback refresh does not repeat every history page. */
const cachedQuotePages=unstable_cache(
 async(symbol:CryptoPair,start:string,end:string)=>fetchQuotePages(symbol,start,end,fetch),
 ["crypto-second-chart-quote-history-v1"],
 {revalidate:60}
);

async function readCryptoQuoteHistory(symbol:CryptoPair,interval:CryptoInterval,now:number,fetcher:typeof fetch){
 const seconds=Number(interval.slice(0,-1));
 const historyMs=Math.min(15*60_000,Math.max(90_000,seconds*60_000+30_000));
 const baseEndMs=Math.floor(now/60_000)*60_000;
 const baseStart=new Date(baseEndMs-historyMs).toISOString(),baseEnd=new Date(baseEndMs).toISOString();
 const basePromise=fetcher===fetch
  ? cachedQuotePages(symbol,baseStart,baseEnd)
  : fetchQuotePages(symbol,baseStart,baseEnd,fetcher);
 const recentPromise=baseEndMs<now
  ? fetchQuotePages(symbol,baseEnd,new Date(now).toISOString(),fetcher,2)
  : Promise.resolve({items:[],bounded:false,rateLimited:false});
 const [baseResult,recentResult]=await Promise.allSettled([basePromise,recentPromise]);
 if(baseResult.status==="rejected"&&recentResult.status==="rejected")throw baseResult.reason;
 const baseData=baseResult.status==="fulfilled"?baseResult.value:{items:[],bounded:true,rateLimited:baseResult.reason instanceof CryptoProviderError&&baseResult.reason.rateLimited};
 const recentData=recentResult.status==="fulfilled"?recentResult.value:{items:[],bounded:true,rateLimited:recentResult.reason instanceof CryptoProviderError&&recentResult.reason.rateLimited};
 const bounded=historyMs<15*60_000||baseData.bounded||recentData.bounded;
 return {quotes:{[symbol]:[...baseData.items,...recentData.items]},...(bounded?{next_page_token:"bounded"}:{}),rateLimited:baseData.rateLimited||recentData.rateLimited};
}
const cachedLongBars=unstable_cache((symbol:CryptoPair,interval:CryptoInterval,boundary:number)=>provider("bars",{symbols:symbol,...cryptoChartWindow(interval,boundary+1),end:new Date(boundary).toISOString(),sort:"desc",limit:String(cryptoBarLimit(interval)+5),timeframe:cryptoTimeframe(interval)},fetch),["crypto-long-chart-v1"],{revalidate:300});
export async function readCryptoMarket(symbol: CryptoPair, interval: CryptoInterval, fetcher: typeof fetch = fetch, clock: () => number = Date.now, includeChart = true): Promise<CryptoReading> {
  const start = clock();
  const fast = isFastCryptoInterval(interval);
  const through = fast ? start : interval==="4h"&&fetcher===fetch?Math.floor(start/300_000)*300_000-1:completedCryptoBoundary(interval,start);
  const timeframe = cryptoTimeframe(interval);
  const quoteCandles=interval.endsWith("s");
  const [snapshotResult, chartResult, historyQuoteResult] = await Promise.allSettled([
    provider("snapshots", {symbols:cryptoPairs.map(p=>p.symbol).join(",")}, fetcher),
    includeChart ? (longCryptoInterval(interval)&&fetcher===fetch?cachedLongBars(symbol,interval,through):provider(fast ? "trades" : "bars", {
      symbols:symbol, ...cryptoChartWindow(interval, start), end:new Date(through).toISOString(), sort:"desc", limit:fast?(quoteCandles?"10000":"2000"):String(cryptoBarLimit(interval)+5),
      ...(!fast ? {timeframe} : {}),
    }, fetcher)) : Promise.resolve(null),
    includeChart && quoteCandles ? readCryptoQuoteHistory(symbol,interval,start,fetcher) : Promise.resolve(null),
  ]);
  const now = clock();
  const quotes = snapshotResult.status === "fulfilled" ? normalizeCryptoSnapshots(snapshotResult.value, now) : [];
  const normalized = chartResult.status === "fulfilled" ? normalizeCryptoChart(chartResult.value, symbol, interval, now) : {bars:[],bounded:false,asOf:null};
  const historyQuotes = quoteCandles && historyQuoteResult.status === "fulfilled"
    ? normalizeCryptoQuotes(historyQuoteResult.value,symbol,interval,now) : {quotes:[],bounded:false};
  const hasChartData=normalized.bars.length>0||historyQuotes.quotes.length>0;
  const quoteError = quotes.length ? null : reason(snapshotResult, "No valid crypto quotes returned by Alpaca.");
  const chartError = !includeChart || hasChartData ? null : reason(chartResult, "No verified observations for this interval.");
  const historyRateLimited=historyQuoteResult.status==="fulfilled"&&Boolean(record(historyQuoteResult.value)?.rateLimited);
  const rateLimited = historyRateLimited||[snapshotResult,chartResult,historyQuoteResult].some(r=>r.status === "rejected" && r.reason instanceof CryptoProviderError && r.reason.rateLimited);
  return {status:quotes.length && (!includeChart || hasChartData) ? "ok" : quotes.length || hasChartData ? "partial" : "unavailable",
    source:cryptoSource, retrievedAt:new Date(now).toISOString(), adjustmentMethod:"raw", quotes, quoteError,
    chart:{symbol,interval,...normalized,...(quoteCandles?{quotes:historyQuotes.quotes,bounded:normalized.bounded||historyQuotes.bounded}:{}),through,error:chartError}, rateLimited};
}

/** The market tab needs a single batched snapshot, not an unused chart request. */
export function readCryptoQuotes(fetcher: typeof fetch = fetch, clock: () => number = Date.now) {
  return readCryptoMarket("BTC/USD","1m",fetcher,clock,false);
}
