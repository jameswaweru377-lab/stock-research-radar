/** Bounded Alpaca Basic/IEX data adapter for Momentum Radar. No SIP upgrade or paid feed. */
import { unstable_cache } from "next/cache";
import type { MomentumBar } from "./momentum-engine";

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
const LISTED_EXCHANGES = new Set(["NASDAQ", "NYSE", "AMEX", "NYSEAMERICAN", "NYSEARCA", "ARCA", "BATS", "CBOE"]);
const COMMON_EQUITY = /\b(common stock|common shares?|ordinary shares?|ordinary share|american depositary shares?)\b/i;
const EXCLUDED_SECURITY = /\b(warrants?|units?|rights?|preferred|etf|etn|fund|trust|notes?|bonds?|debentures?|index|portfolio)\b/i;
const MAX_ASSET_BYTES = 16 * 1024 * 1024;
const MAX_BAR_BYTES = 2 * 1024 * 1024;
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
  return { timestamp: new Date(timestamp).toISOString(), open, high, low, close, volume };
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


export type MomentumRecentBarsResult = {
  status: "ok" | "unavailable";
  feed: "IEX";
  requestedCount: number;
  barsBySymbol: Record<string, MomentumBar[]>;
  staleCount: number;
  missingCount: number;
  invalidCount: number;
  batches: number;
  reason: string | null;
};
export type MomentumSnapshot = {
  dailyVolume: number;
  dailyVwap: number;
  dailyBarAt: string;
  quoteBid: number | null;
  quoteAsk: number | null;
  quoteAt: string | null;
};
export type MomentumSnapshotsResult = {
  status: "ok" | "unavailable";
  snapshots: Record<string, MomentumSnapshot>;
  missingCount: number;
  invalidCount: number;
  batches: number;
  reason: string | null;
};
export type MomentumHistoricalBarsResult = {
  status: "ok" | "unavailable";
  barsBySymbol: Record<string, MomentumBar[]>;
  barCount: number;
  pages: number;
  reason: string | null;
};
const MAX_HISTORICAL_BAR_BYTES = 8 * 1024 * 1024;
const emptyRecent = (count:number,batches:number,reason:string):MomentumRecentBarsResult=>({
  status:"unavailable",feed:"IEX",requestedCount:count,barsBySymbol:{},staleCount:0,missingCount:0,invalidCount:0,batches,reason,
});
function parseBarsMap(payload:unknown):{bars:Record<string,unknown[]>;nextPageToken:string|null}|null{
  if(typeof payload!=="object"||payload===null||Array.isArray(payload))return null;
  const row=payload as Record<string,unknown>;
  const raw=row.bars;
  if(typeof raw!=="object"||raw===null||Array.isArray(raw))return null;
  const bars:Record<string,unknown[]>={};
  for(const [symbol,value] of Object.entries(raw)){
    if(!Array.isArray(value))return null;
    bars[symbol]=value;
  }
  const token=row.next_page_token;
  if(token!==undefined&&token!==null&&typeof token!=="string")return null;
  return {bars,nextPageToken:typeof token==="string"?token:null};
}
async function fetchHistoricalBarsPage(
  symbols:string[],start:string,end:string,timeframe:"1Min"|"5Min",pageToken:string|null,
  auth:{key:string;secret:string},fetcher:typeof fetch,limit:number,
):Promise<{bars:Record<string,unknown[]>;nextPageToken:string|null}>{
  const url=new URL("https://data.alpaca.markets/v2/stocks/bars");
  url.searchParams.set("symbols",symbols.join(","));
  url.searchParams.set("timeframe",timeframe);
  url.searchParams.set("start",start);
  url.searchParams.set("end",end);
  url.searchParams.set("feed","iex");
  url.searchParams.set("adjustment","split");
  url.searchParams.set("currency","USD");
  url.searchParams.set("sort","asc");
  url.searchParams.set("limit",String(limit));
  if(pageToken)url.searchParams.set("page_token",pageToken);
  const response=await fetcher(url,{
    method:"GET",headers:{"APCA-API-KEY-ID":auth.key,"APCA-API-SECRET-KEY":auth.secret,Accept:"application/json"},
    cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12_000),
  });
  if(!response.ok){
    await response.body?.cancel().catch(()=>undefined);
    throw new Error(response.status===401||response.status===403?"Alpaca IEX historical-bar access is unavailable.":"Alpaca historical-bar request failed.");
  }
  const parsed=parseBarsMap(await readJson(response,MAX_HISTORICAL_BAR_BYTES));
  if(!parsed)throw new Error("Alpaca returned an invalid historical-bar response.");
  return parsed;
}
export async function getAlpacaRecentMomentumBars(
  symbols:string[],startTimestamp:string,endTimestamp:string,timeframe:"1Min"|"5Min",deps:Dependencies & {maxAgeSeconds?:number;maxPages?:number}={},
):Promise<MomentumRecentBarsResult>{
  const unique=[...new Set(symbols.map(symbol=>typeof symbol==="string"?symbol.trim().toUpperCase():""))];
  if(!symbols.length||symbols.length>15_000||unique.some(symbol=>!SYMBOL.test(symbol))||
    !Number.isFinite(Date.parse(startTimestamp))||!Number.isFinite(Date.parse(endTimestamp))||Date.parse(startTimestamp)>=Date.parse(endTimestamp)){
    return emptyRecent(symbols.length,0,"Invalid symbol batch or historical-bar window.");
  }
  const env=deps.env??process.env,auth=credentials(env);
  const batches:string[][]=[];
  for(let i=0;i<unique.length;i+=BATCH_SIZE)batches.push(unique.slice(i,i+BATCH_SIZE));
  if(!auth)return emptyRecent(unique.length,batches.length,"Alpaca server credentials are not configured.");
  const now=deps.clock?.()??new Date(),maxAgeSeconds=deps.maxAgeSeconds??600,maxPages=deps.maxPages??2;
  if(!Number.isFinite(now.valueOf())||!Number.isSafeInteger(maxAgeSeconds)||maxAgeSeconds<60||maxAgeSeconds>1800||
    !Number.isSafeInteger(maxPages)||maxPages<1||maxPages>5)return emptyRecent(unique.length,batches.length,"Invalid bar freshness or pagination limits.");
  const barsBySymbol:Record<string,MomentumBar[]>={};
  let staleCount=0,missingCount=0,invalidCount=0;
  try{
    for(let i=0;i<batches.length;i+=CONCURRENCY){
      const group=batches.slice(i,i+CONCURRENCY);
      const results=await Promise.all(group.map(async batch=>{
        let pageToken:string|null=null,pages=0;
        const combined:Record<string,unknown[]>={};
        do{
          const page=await fetchHistoricalBarsPage(batch,startTimestamp,endTimestamp,timeframe,pageToken,auth,deps.fetcher??fetch,Math.min(10_000,batch.length*(timeframe==="1Min"?61:16)+100));
          for(const [symbol,rows] of Object.entries(page.bars))combined[symbol]=[...(combined[symbol]??[]),...rows];
          pageToken=page.nextPageToken;
          pages++;
          if(pageToken&&pages>=maxPages)throw new Error("Alpaca recent-bar response exceeded the bounded page limit.");
        }while(pageToken);
        return combined;
      }));
      group.forEach((batch,index)=>{
        const responseBars=results[index];
        for(const symbol of batch){
          if(!Object.hasOwn(responseBars,symbol)){missingCount++;continue;}
          const raw=responseBars[symbol];
          const parsed=raw.map(parseBar);
          const valid=parsed.filter((bar):bar is MomentumBar=>bar!==null).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
          invalidCount+=raw.length-valid.length;
          const inWindow=valid.filter(bar=>{
            const stamp=Date.parse(bar.timestamp),age=(now.valueOf()-stamp)/1000;
            return stamp>=Date.parse(startTimestamp)&&stamp<=Date.parse(endTimestamp)&&age>=-30;
          });
          const latest=inWindow[inWindow.length-1];
          if(!latest||(now.valueOf()-Date.parse(latest.timestamp))/1000>maxAgeSeconds){staleCount++;continue;}
          barsBySymbol[symbol]=inWindow;
        }
      });
    }
    return {status:"ok",feed:"IEX",requestedCount:unique.length,barsBySymbol,staleCount,missingCount,invalidCount,batches:batches.length,reason:null};
  }catch(error){
    return emptyRecent(unique.length,batches.length,error instanceof Error?error.message:"Alpaca recent IEX bars unavailable.");
  }
}
export async function getAlpacaHistoricalMomentumBars(
  symbols:string[],startTimestamp:string,endTimestamp:string,timeframe:"1Min"|"5Min",deps:Dependencies & {maxPages?:number}={},
):Promise<MomentumHistoricalBarsResult>{
  const unique=[...new Set(symbols.map(symbol=>typeof symbol==="string"?symbol.trim().toUpperCase():""))];
  if(!symbols.length||symbols.length>300||unique.some(symbol=>!SYMBOL.test(symbol))||
    !Number.isFinite(Date.parse(startTimestamp))||!Number.isFinite(Date.parse(endTimestamp))||Date.parse(startTimestamp)>=Date.parse(endTimestamp)){
    return {status:"unavailable",barsBySymbol:{},barCount:0,pages:0,reason:"Invalid candidate symbols or historical-bar window."};
  }
  const auth=credentials(deps.env??process.env);
  if(!auth)return {status:"unavailable",barsBySymbol:{},barCount:0,pages:0,reason:"Alpaca server credentials are not configured."};
  const maxPages=deps.maxPages??8;
  if(!Number.isSafeInteger(maxPages)||maxPages<1||maxPages>12)return {status:"unavailable",barsBySymbol:{},barCount:0,pages:0,reason:"Invalid historical pagination limit."};
  const barsBySymbol:Record<string,MomentumBar[]>={};
  let pageToken:string|null=null,pages=0,barCount=0;
  try{
    do{
      const page=await fetchHistoricalBarsPage(unique,startTimestamp,endTimestamp,timeframe,pageToken,auth,deps.fetcher??fetch,10_000);
      for(const [symbol,rows] of Object.entries(page.bars)){
        if(!unique.includes(symbol))continue;
        const parsed=rows.map(parseBar).filter((bar):bar is MomentumBar=>bar!==null);
        barsBySymbol[symbol]=[...(barsBySymbol[symbol]??[]),...parsed];
        barCount+=parsed.length;
        if(barCount>100_000)throw new Error("Alpaca historical momentum batch exceeded its 100,000-bar safety limit.");
      }
      pageToken=page.nextPageToken;
      pages++;
      if(pageToken&&pages>=maxPages)throw new Error("Alpaca historical momentum batch exceeded its bounded page limit.");
    }while(pageToken);
    for(const rows of Object.values(barsBySymbol))rows.sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
    return {status:"ok",barsBySymbol,barCount,pages,reason:null};
  }catch(error){
    return {status:"unavailable",barsBySymbol:{},barCount:0,pages,reason:error instanceof Error?error.message:"Alpaca historical momentum bars unavailable."};
  }
}
export async function getAlpacaMomentumSnapshots(
  symbols:string[],deps:Dependencies={},
):Promise<MomentumSnapshotsResult>{
  const unique=[...new Set(symbols.map(symbol=>typeof symbol==="string"?symbol.trim().toUpperCase():""))];
  if(symbols.length===0||symbols.length>300||unique.some(symbol=>!SYMBOL.test(symbol))){
    return {status:"unavailable",snapshots:{},missingCount:0,invalidCount:0,batches:0,reason:"Invalid momentum snapshot symbol batch."};
  }
  const auth=credentials(deps.env??process.env);
  if(!auth)return {status:"unavailable",snapshots:{},missingCount:0,invalidCount:0,batches:1,reason:"Alpaca server credentials are not configured."};
  try{
    const url=new URL("https://data.alpaca.markets/v2/stocks/snapshots");
    url.searchParams.set("symbols",unique.join(","));
    url.searchParams.set("feed","iex");
    url.searchParams.set("currency","USD");
    const response=await (deps.fetcher??fetch)(url,{
      method:"GET",headers:{"APCA-API-KEY-ID":auth.key,"APCA-API-SECRET-KEY":auth.secret,Accept:"application/json"},
      cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10_000),
    });
    if(!response.ok){await response.body?.cancel().catch(()=>undefined);throw new Error(response.status===401||response.status===403?"Alpaca IEX snapshot access is unavailable.":"Alpaca momentum snapshot request failed.");}
    const payload=await readJson(response,4*1024*1024);
    if(typeof payload!=="object"||payload===null||Array.isArray(payload))throw new Error("Alpaca returned an invalid momentum snapshot response.");
    const snapshots:Record<string,MomentumSnapshot>={};
    let missingCount=0,invalidCount=0;
    const rows=payload as Record<string,unknown>;
    for(const symbol of unique){
      if(!Object.hasOwn(rows,symbol)){missingCount++;continue;}
      const snapshot=rows[symbol] as Record<string,unknown>|null;
      const daily=snapshot&&typeof snapshot==="object"&&!Array.isArray(snapshot)?snapshot.dailyBar as Record<string,unknown>|null:null;
      const quote=snapshot&&typeof snapshot==="object"&&!Array.isArray(snapshot)?snapshot.latestQuote as Record<string,unknown>|null:null;
      if(!daily||typeof daily!=="object"||!Number.isSafeInteger(daily.v)||Number(daily.v)<=0||
        typeof daily.vw!=="number"||!Number.isFinite(daily.vw)||daily.vw<=0||
        typeof daily.t!=="string"||!Number.isFinite(Date.parse(daily.t))){
        invalidCount++;continue;
      }
      let quoteBid:number|null=null,quoteAsk:number|null=null,quoteAt:string|null=null;
      if(quote&&typeof quote==="object"&&!Array.isArray(quote)&&
        typeof quote.bp==="number"&&Number.isFinite(quote.bp)&&quote.bp>0&&
        typeof quote.ap==="number"&&Number.isFinite(quote.ap)&&quote.ap>=quote.bp&&
        typeof quote.t==="string"&&Number.isFinite(Date.parse(quote.t))){
        quoteBid=quote.bp;quoteAsk=quote.ap;quoteAt=new Date(quote.t).toISOString();
      }
      snapshots[symbol]={
        dailyVolume:Number(daily.v),dailyVwap:daily.vw,dailyBarAt:new Date(daily.t).toISOString(),
        quoteBid,quoteAsk,quoteAt,
      };
    }
    return {status:"ok",snapshots,missingCount,invalidCount,batches:1,reason:null};
  }catch(error){
    return {status:"unavailable",snapshots:{},missingCount:0,invalidCount:0,batches:1,reason:error instanceof Error?error.message:"Alpaca momentum snapshots unavailable."};
  }
}
