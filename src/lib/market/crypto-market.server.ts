import { fetchWithoutRedirect } from "../fetch-without-redirect";
import { cryptoPairs, cryptoSource, cryptoChartWindow, isFastCryptoInterval, normalizeCryptoSnapshots, normalizeCryptoChart, normalizeCryptoQuotes, type CryptoPair, type CryptoInterval, type CryptoReading } from "./crypto-market";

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
export async function readCryptoMarket(symbol: CryptoPair, interval: CryptoInterval, fetcher: typeof fetch = fetch, clock: () => number = Date.now, includeChart = true): Promise<CryptoReading> {
  const start = clock();
  const fast = isFastCryptoInterval(interval);
  const through = fast ? start : Math.floor(start / 60_000) * 60_000 - 1;
  const timeframe = interval === "1h" ? "1Hour" : interval.slice(0,-1)+"Min";
  const quoteCandles=interval.endsWith("s");
  const [snapshotResult, chartResult, historyQuoteResult] = await Promise.allSettled([
    provider("snapshots", {symbols:cryptoPairs.map(p=>p.symbol).join(",")}, fetcher),
    includeChart ? provider(fast ? "trades" : "bars", {
      symbols:symbol, ...cryptoChartWindow(interval, start), end:new Date(through).toISOString(), sort:"desc", limit:fast?(quoteCandles?"10000":"2000"):"125",
      ...(!fast ? {timeframe} : {}),
    }, fetcher) : Promise.resolve(null),
    includeChart && quoteCandles ? provider("quotes",{
      symbols:symbol,...cryptoChartWindow(interval,start),end:new Date(through).toISOString(),sort:"desc",limit:"10000",
    },fetcher) : Promise.resolve(null),
  ]);
  const now = clock();
  const quotes = snapshotResult.status === "fulfilled" ? normalizeCryptoSnapshots(snapshotResult.value, now) : [];
  const normalized = chartResult.status === "fulfilled" ? normalizeCryptoChart(chartResult.value, symbol, interval, now) : {bars:[],bounded:false,asOf:null};
  const historyQuotes = quoteCandles && historyQuoteResult.status === "fulfilled"
    ? normalizeCryptoQuotes(historyQuoteResult.value,symbol,interval,now) : {quotes:[],bounded:false};
  const hasChartData=normalized.bars.length>0||historyQuotes.quotes.length>0;
  const quoteError = quotes.length ? null : reason(snapshotResult, "No valid crypto quotes returned by Alpaca.");
  const chartError = !includeChart || hasChartData ? null : reason(chartResult, "No verified observations for this interval.");
  const rateLimited = [snapshotResult,chartResult,historyQuoteResult].some(r=>r.status === "rejected" && r.reason instanceof CryptoProviderError && r.reason.rateLimited);
  return {status:quotes.length && (!includeChart || hasChartData) ? "ok" : quotes.length || hasChartData ? "partial" : "unavailable",
    source:cryptoSource, retrievedAt:new Date(now).toISOString(), adjustmentMethod:"raw", quotes, quoteError,
    chart:{symbol,interval,...normalized,...(quoteCandles?{quotes:historyQuotes.quotes,bounded:normalized.bounded||historyQuotes.bounded}:{}),through,error:chartError}, rateLimited};
}

/** The market tab needs a single batched snapshot, not an unused chart request. */
export function readCryptoQuotes(fetcher: typeof fetch = fetch, clock: () => number = Date.now) {
  return readCryptoMarket("BTC/USD","1m",fetcher,clock,false);
}
