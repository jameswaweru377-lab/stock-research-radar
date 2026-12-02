/** Bounded Alpaca Basic/IEX data adapter for Momentum Radar. No SIP upgrade or paid feed. */
import { unstable_cache } from "next/cache";
import type { MomentumBar } from "./momentum-engine";
import { marketSessionDate, marketSessionOpen, marketSessionStartTimestamp } from "../studio/market-session";
import type { HistoricalMomentumSession, HistoricalDailyBar } from "./momentum-baseline";

export type AlpacaMomentumAsset = { symbol: string; name: string; exchange: string };
export type MomentumUniverseResult = {
  status: "ok" | "unavailable";
  symbols: string[];
  activeUsEquityAssets: number;
  tradableListedAssets: number;
  candidateCount: number;
  excludedCount: number;
  reason: string | null;
};
export type LatestBarsResult = {
  status: "ok" | "unavailable";
  feed: "IEX";
  requestedCount: number;
  freshBars: Record<string, MomentumBar>;
  staleCount: number;
  missingCount: number;
  invalidCount: number;
  batches: number;
  reason: string | null;
};
type Dependencies = { env?: Record<string, string | undefined>; fetcher?: typeof fetch; clock?: () => Date };
const SYMBOL = /^[A-Z][A-Z0-9.-]{0,14}$/;
const LISTED_EXCHANGES = new Set(["NASDAQ", "NYSE", "AMEX"]);
const COMMON_EQUITY = /\b(common stock|common shares?|ordinary shares?|ordinary share|american depositary shares?)\b/i;
const EXCLUDED_SECURITY = /\b(warrants?|units?|rights?|preferred|etf|etn|fund|trust|notes?|bonds?|debentures?|index|portfolio)\b/i;
const MAX_ASSET_BYTES = 16 * 1024 * 1024;
const MAX_BAR_BYTES = 8 * 1024 * 1024;
const BATCH_SIZE = 300;
const CONCURRENCY = 4;
const emptyUniverse = (reason: string): MomentumUniverseResult => ({
  status: "unavailable", symbols: [], activeUsEquityAssets: 0, tradableListedAssets: 0,
  candidateCount: 0, excludedCount: 0, reason,
});
const emptyBars = (requestedCount: number, batches: number, reason: string): LatestBarsResult => ({
  status: "unavailable", feed: "IEX", requestedCount, freshBars: {}, staleCount: 0,
  missingCount: 0, invalidCount: 0, batches, reason,
});
function credentials(env: Record<string, string | undefined>) {
  const key = env.ALPACA_API_KEY;
  const secret = env.ALPACA_API_SECRET;
  return key && secret ? { key, secret } : null;
}
async function readJson(response: Response, maxBytes: number): Promise<unknown> {
  const length = response.headers.get("content-length");
  if (length !== null && (!/^\d{1,9}$/.test(length) || Number(length) > maxBytes)) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("Alpaca response too large");
  }
  if (!response.body) throw new Error("Alpaca response body missing");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error("Alpaca response too large");
      }
      text += decoder.decode(next.value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text) as unknown;
  } finally {
    reader.releaseLock();
  }
}
function parseAssets(payload: unknown): { assets: AlpacaMomentumAsset[]; active: number; tradable: number } | null {
  if (!Array.isArray(payload) || payload.length > 30_000) return null;
  const rows = payload as unknown[];
  const valid: AlpacaMomentumAsset[] = [];
  let tradable = 0;
  for (const value of rows) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) continue;
    const asset = value as Record<string, unknown>;
    if (asset.status !== "active" || asset.class !== "us_equity") continue;
    if (asset.tradable === true) tradable++;
    const symbol = typeof asset.symbol === "string" ? asset.symbol.toUpperCase() : "";
    const name = typeof asset.name === "string" ? asset.name.trim() : "";
    const exchange = typeof asset.exchange === "string" ? asset.exchange.toUpperCase() : "";
    if (!asset.tradable || !SYMBOL.test(symbol) || !name || !LISTED_EXCHANGES.has(exchange) ||
        !COMMON_EQUITY.test(name) || EXCLUDED_SECURITY.test(name)) continue;
    valid.push({ symbol, name, exchange });
  }
  const unique = new Map<string, AlpacaMomentumAsset>();
  for (const asset of valid) if (!unique.has(asset.symbol)) unique.set(asset.symbol, asset);
  return { assets: [...unique.values()].sort((a, b) => a.symbol.localeCompare(b.symbol)), active: rows.length, tradable };
}
export async function loadAlpacaMomentumUniverse(deps: Dependencies = {}): Promise<MomentumUniverseResult> {
  const env = deps.env ?? process.env;
  const auth = credentials(env);
  if (!auth) return emptyUniverse("Alpaca server credentials are not configured.");
  try {
    const url = new URL("https://paper-api.alpaca.markets/v2/assets");
    url.searchParams.set("status", "active");
    url.searchParams.set("asset_class", "us_equity");
    const response = await (deps.fetcher ?? fetch)(url, {
      method: "GET",
      headers: { "APCA-API-KEY-ID": auth.key, "APCA-API-SECRET-KEY": auth.secret, Accept: "application/json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return emptyUniverse(response.status === 401 || response.status === 403 ? "Alpaca rejected the configured asset-directory credentials." : "Alpaca asset-directory request failed.");
    }
    const parsed = parseAssets(await readJson(response, MAX_ASSET_BYTES));
    if (!parsed) return emptyUniverse("Alpaca returned an invalid active-equity directory.");
    return {
      status: "ok", symbols: parsed.assets.map(asset => asset.symbol),
      activeUsEquityAssets: parsed.active, tradableListedAssets: parsed.tradable,
      candidateCount: parsed.assets.length, excludedCount: Math.max(0, parsed.active - parsed.assets.length), reason: null,
    };
  } catch {
    return emptyUniverse("Alpaca active-equity directory is temporarily unavailable.");
  }
}
function parseBar(value: unknown): MomentumBar | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const bar = value as Record<string, unknown>;
  const timestamp = typeof bar.t === "string" ? bar.t : "";
  const open = bar.o, high = bar.h, low = bar.l, close = bar.c, volume = bar.v;
  if (!Number.isFinite(Date.parse(timestamp)) || typeof open !== "number" || !Number.isFinite(open) || open <= 0 ||
      typeof high !== "number" || !Number.isFinite(high) || high <= 0 ||
      typeof low !== "number" || !Number.isFinite(low) || low <= 0 ||
      typeof close !== "number" || !Number.isFinite(close) || close <= 0 ||
      typeof volume !== "number" || !Number.isSafeInteger(volume) || volume <= 0 ||
      low > Math.min(open, close) || high < Math.max(open, close) || low > high) return null;
  const vwap = typeof bar.vw === "number" && Number.isFinite(bar.vw) && bar.vw > 0 ? bar.vw : null;
  return { timestamp: new Date(timestamp).toISOString(), open, high, low, close, volume, vwap };
}
async function fetchBarBatch(symbols: string[], auth: { key: string; secret: string }, fetcher: typeof fetch): Promise<Record<string, unknown> | null> {
  const url = new URL("https://data.alpaca.markets/v2/stocks/bars/latest");
  url.searchParams.set("symbols", symbols.join(","));
  url.searchParams.set("feed", "iex");
  url.searchParams.set("currency", "USD");
  const response = await fetcher(url, {
    method: "GET",
    headers: { "APCA-API-KEY-ID": auth.key, "APCA-API-SECRET-KEY": auth.secret, Accept: "application/json" },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(response.status === 401 || response.status === 403 ? "Alpaca IEX feed access is unavailable." : "Alpaca latest-bar request failed.");
  }
  const payload = await readJson(response, MAX_BAR_BYTES);
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  const bars = (payload as Record<string, unknown>).bars;
  return typeof bars === "object" && bars !== null && !Array.isArray(bars) ? bars as Record<string, unknown> : null;
}
export async function getAlpacaLatestMomentumBars(
  symbols: string[],
  sessionStartTimestamp: string,
  deps: Dependencies & { maxAgeSeconds?: number } = {},
): Promise<LatestBarsResult> {
  const unique = [...new Set(symbols.map(symbol => typeof symbol === "string" ? symbol.trim().toUpperCase() : ""))];
  if (!symbols.length || symbols.length > 15_000 || unique.some(symbol => !SYMBOL.test(symbol)) ||
      !Number.isFinite(Date.parse(sessionStartTimestamp))) return emptyBars(symbols.length, 0, "Invalid symbol batch or session start.");
  const env = deps.env ?? process.env;
  const auth = credentials(env);
  if (!auth) return emptyBars(unique.length, Math.ceil(unique.length / BATCH_SIZE), "Alpaca server credentials are not configured.");
  const now = deps.clock?.() ?? new Date();
  const maxAgeSeconds = deps.maxAgeSeconds ?? 120;
  if (!Number.isFinite(now.valueOf()) || !Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 30 || maxAgeSeconds > 600) {
    return emptyBars(unique.length, Math.ceil(unique.length / BATCH_SIZE), "Invalid freshness window.");
  }
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += BATCH_SIZE) batches.push(unique.slice(i, i + BATCH_SIZE));
  const freshBars: Record<string, MomentumBar> = {};
  let staleCount = 0, missingCount = 0, invalidCount = 0;
  try {
    for (let i = 0; i < batches.length; i += CONCURRENCY) {
      const group = batches.slice(i, i + CONCURRENCY);
      const results = await Promise.all(group.map(batch => fetchBarBatch(batch, auth, deps.fetcher ?? fetch)));
      group.forEach((batch, index) => {
        const responseBars = results[index];
        if (!responseBars) { invalidCount += batch.length; return; }
        for (const symbol of batch) {
          if (!Object.hasOwn(responseBars, symbol)) { missingCount++; continue; }
          const bar = parseBar(responseBars[symbol]);
          if (!bar) { invalidCount++; continue; }
          const stamp = Date.parse(bar.timestamp);
          const age = (now.valueOf() - stamp) / 1000;
          if (stamp < Date.parse(sessionStartTimestamp) || age < -30 || age > maxAgeSeconds) {
            staleCount++;
            continue;
          }
          freshBars[symbol] = bar;
        }
      });
    }
    return {
      status: "ok", feed: "IEX", requestedCount: unique.length, freshBars,
      staleCount, missingCount, invalidCount, batches: batches.length, reason: null,
    };
  } catch (error) {
    return emptyBars(unique.length, batches.length, error instanceof Error ? error.message : "Alpaca IEX latest bars unavailable.");
  }
}

const cachedMomentumUniverse = unstable_cache(async () => {
  const result = await loadAlpacaMomentumUniverse();
  if (result.status !== "ok") throw new Error(result.reason ?? "Alpaca universe unavailable");
  return result;
}, ["alpaca-momentum-universe-v1"], { revalidate: 21_600 });

export async function getCachedAlpacaMomentumUniverse(): Promise<MomentumUniverseResult> {
  try { return await cachedMomentumUniverse(); }
  catch { return emptyUniverse("Cached Alpaca active-equity universe is unavailable."); }
}


export type HistoricalMomentumDataResult = {
  status: "ok" | "unavailable";
  historyBySymbol: Record<string, HistoricalMomentumSession[]>;
  dailyBarsBySymbol: Record<string, HistoricalDailyBar[]>;
  requestedCount: number;
  returnedBars: number;
  pages: number;
  reason: string | null;
};
export type RecentMomentumBarsResult = {
  status: "ok" | "unavailable";
  barsBySymbol: Record<string, MomentumBar[]>;
  requestedCount: number;
  returnedBars: number;
  pages: number;
  missingCount: number;
  reason: string | null;
};
type HistoricalBarDependencies = Dependencies;
const emptyHistorical = (requestedCount:number,reason:string,pages=0):HistoricalMomentumDataResult=>({
  status:"unavailable",historyBySymbol:{},dailyBarsBySymbol:{},requestedCount,returnedBars:0,pages,reason,
});
const emptyRecent = (requestedCount:number,reason:string,pages=0):RecentMomentumBarsResult=>({
  status:"unavailable",barsBySymbol:{},requestedCount,returnedBars:0,pages,missingCount:requestedCount,reason,
});
async function loadMultiSymbolBars(
 symbols:string[], timeframe:"1Min"|"5Min", start:string, end:string,
 deps:HistoricalBarDependencies,
):Promise<{bySymbol:Record<string,MomentumBar[]>;pages:number;count:number}>{
 const auth=credentials(deps.env??process.env);
 if(!auth)throw new Error("Alpaca server credentials are not configured.");
 const fetcher=deps.fetcher??fetch;
 const bySymbol:Record<string,MomentumBar[]>={};
 let pageToken:string|null=null,pages=0,count=0;
 do{
  const url=new URL("https://data.alpaca.markets/v2/stocks/bars");
  url.searchParams.set("symbols",symbols.join(","));
  url.searchParams.set("timeframe",timeframe);
  url.searchParams.set("start",start);
  url.searchParams.set("end",end);
  url.searchParams.set("limit","10000");
  url.searchParams.set("feed","iex");
  url.searchParams.set("currency","USD");
  url.searchParams.set("sort","asc");
  if(pageToken)url.searchParams.set("page_token",pageToken);
  const response=await fetcher(url,{
   method:"GET",
   headers:{"APCA-API-KEY-ID":auth.key,"APCA-API-SECRET-KEY":auth.secret,Accept:"application/json"},
   cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10_000),
  });
  if(!response.ok){
   await response.body?.cancel().catch(()=>undefined);
   throw new Error(response.status===401||response.status===403?"Alpaca IEX historical access is unavailable.":"Alpaca historical bars request failed.");
  }
  const payload=await readJson(response,MAX_BAR_BYTES);
  if(typeof payload!=="object"||payload===null||Array.isArray(payload))throw new Error("Alpaca historical bars response had an invalid shape.");
  const body=payload as Record<string,unknown>;
  const rows=body.bars;
  if(typeof rows!=="object"||rows===null||Array.isArray(rows))throw new Error("Alpaca historical bars map was missing.");
  for(const [symbol,rawBars] of Object.entries(rows as Record<string,unknown>)){
   if(!symbols.includes(symbol)||!Array.isArray(rawBars))continue;
   const target=bySymbol[symbol]??(bySymbol[symbol]=[]);
   for(const raw of rawBars){
    const bar=parseBar(raw);
    if(bar){target.push(bar);count++;}
   }
  }
  pageToken=typeof body.next_page_token==="string"&&body.next_page_token?body.next_page_token:null;
  pages++;
  if(pages>80)throw new Error("Alpaca historical bars pagination exceeded its safety limit.");
 }while(pageToken);
 for(const bars of Object.values(bySymbol)){
  const unique=new Map<string,MomentumBar>();
  for(const bar of bars)unique.set(bar.timestamp,bar);
  bars.splice(0,bars.length,...[...unique.values()].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp)));
 }
 return {bySymbol,pages,count};
}

/** Fetches five complete prior IEX sessions of 5-minute bars for same-time-of-day baselines. */
export async function getAlpacaHistoricalMomentumSessions(
 symbols:string[],currentSessionDate:string,deps:HistoricalBarDependencies={},
):Promise<HistoricalMomentumDataResult>{
 const unique=[...new Set(symbols.map(value=>typeof value==="string"?value.trim().toUpperCase():""))];
 if(!unique.length||unique.length>500||unique.some(symbol=>!SYMBOL.test(symbol))||
    !/^\\d{4}-\\d{2}-\\d{2}$/.test(currentSessionDate))return emptyHistorical(symbols.length,"Invalid symbols or session date.");
 const startDate=new Date(currentSessionDate+"T00:00:00Z");
 startDate.setUTCDate(startDate.getUTCDate()-12);
 const start=startDate.toISOString().slice(0,10);
 const end=new Date(currentSessionDate+"T00:00:00Z");
 end.setUTCMilliseconds(end.getUTCMilliseconds()-1);
 try{
  const fetched=await loadMultiSymbolBars(unique,"5Min",start,end.toISOString(),deps);
  const historyBySymbol:Record<string,HistoricalMomentumSession[]>={};
  const dailyBarsBySymbol:Record<string,HistoricalDailyBar[]>={};
  for(const symbol of unique){
   const grouped=new Map<string,MomentumBar[]>();
   for(const bar of fetched.bySymbol[symbol]??[]){
    const date=marketSessionDate(new Date(bar.timestamp));
    if(!date||date>=currentSessionDate||!marketSessionOpen(new Date(bar.timestamp)))continue;
    const sessionStart=marketSessionStartTimestamp(date);
    if(!sessionStart)continue;
    const minuteIndex=(Date.parse(bar.timestamp)-Date.parse(sessionStart))/60_000;
    if(!Number.isInteger(minuteIndex)||minuteIndex<0||minuteIndex>389||minuteIndex%5!==0)continue;
    const group=grouped.get(date)??[];
    group.push(bar);grouped.set(date,group);
   }
   const sessions=[...grouped.entries()].sort((a,b)=>b[0].localeCompare(a[0])).filter(([,bars])=>{
    const maxIndex=Math.max(...bars.map(bar=>(Date.parse(bar.timestamp)-Date.parse(marketSessionStartTimestamp(marketSessionDate(new Date(bar.timestamp))!)!))/60_000));
    return maxIndex>=375&&bars.length>=60;
   }).slice(0,5).sort((a,b)=>a[0].localeCompare(b[0]));
   const history:HistoricalMomentumSession[]=[];
   const daily:HistoricalDailyBar[]=[];
   for(const [sessionDate,bars] of sessions){
    const sessionStartTimestamp=marketSessionStartTimestamp(sessionDate);
    if(!sessionStartTimestamp||!bars.length)continue;
    const volume=bars.reduce((sum,bar)=>sum+bar.volume,0);
    const dollar=bars.reduce((sum,bar)=>sum+(bar.vwap??((bar.high+bar.low+bar.close)/3))*bar.volume,0);
    const last=bars[bars.length-1];
    if(volume<=0||!Number.isFinite(dollar)||dollar<=0)continue;
    history.push({sessionDate,sessionStartTimestamp,bars});
    daily.push({sessionDate,close:last.close,volume,vwap:dollar/volume});
   }
   historyBySymbol[symbol]=history;
   dailyBarsBySymbol[symbol]=daily;
  }
  return {status:"ok",historyBySymbol,dailyBarsBySymbol,requestedCount:unique.length,returnedBars:fetched.count,pages:fetched.pages,reason:null};
 }catch(error){
  return emptyHistorical(unique.length,error instanceof Error?error.message:"Alpaca historical IEX baseline unavailable.");
 }
}

/** Fetches the rolling 61-minute regular-session window used for intraday momentum features. */
export async function getAlpacaRecentMomentumBars(
 symbols:string[],sessionStartTimestamp:string,now=new Date(),deps:HistoricalBarDependencies={},
):Promise<RecentMomentumBarsResult>{
 const unique=[...new Set(symbols.map(value=>typeof value==="string"?value.trim().toUpperCase():""))];
 if(!unique.length||unique.length>500||unique.some(symbol=>!SYMBOL.test(symbol))||
    !Number.isFinite(Date.parse(sessionStartTimestamp))||!Number.isFinite(now.valueOf()))return emptyRecent(symbols.length,"Invalid symbols, session start or clock.");
 const start=Math.max(Date.parse(sessionStartTimestamp),now.valueOf()-61*60_000);
 try{
  const fetched=await loadMultiSymbolBars(unique,"1Min",new Date(start).toISOString(),now.toISOString(),deps);
  const sessionDate=marketSessionDate(now);
  const barsBySymbol:Record<string,MomentumBar[]>={};
  let missingCount=0;
  for(const symbol of unique){
   const bars=(fetched.bySymbol[symbol]??[]).filter(bar=>{
    const stamp=new Date(bar.timestamp);
    return marketSessionDate(stamp)===sessionDate&&marketSessionOpen(stamp)&&Date.parse(bar.timestamp)>=Date.parse(sessionStartTimestamp);
   }).slice(-61);
   barsBySymbol[symbol]=bars;
   if(!bars.length)missingCount++;
  }
  return {status:"ok",barsBySymbol,requestedCount:unique.length,returnedBars:fetched.count,pages:fetched.pages,missingCount,reason:null};
 }catch(error){
  return emptyRecent(unique.length,error instanceof Error?error.message:"Alpaca recent IEX bars unavailable.");
 }
}
