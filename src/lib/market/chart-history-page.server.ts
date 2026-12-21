import {BoundedJsonSizeError,readBoundedJsonBody} from "../bounded-json";
import {unstable_cache} from "next/cache";
import {fetchWithoutRedirect} from "../fetch-without-redirect";
import {parseBars} from "./chart-intervals";
import {chartHistoryPageSize,historyPageBounds,nextHistoryCursor,type ChartHistoryPage} from "./chart-history-page";
import {verifiedStockBars} from "./stock-chart-feed";
import {stockBarSession} from "./stock-chart-session";

export class ChartHistoryError extends Error {
 constructor(message:string,readonly status:number){super(message);}
}
/** Bound decoded response bytes as well as the provider's row count. */
export async function boundedChartJson(response:Response,maxBytes=1_000_000){
 let raw:unknown;
 try{raw=await readBoundedJsonBody(response,maxBytes);}
 catch(error){
  if(error instanceof BoundedJsonSizeError)throw new ChartHistoryError("Oversized chart history response.",502);
  throw error;
 }
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new ChartHistoryError("Invalid chart history response.",502);
 return raw as Record<string,unknown>;
}
export async function fetchHistoryPage(symbol:string,interval:string,adjustment:string,before:string,fetcher:typeof fetch=fetch,now=Date.now()):Promise<ChartHistoryPage>{
 const bounds=historyPageBounds(symbol,interval,before,now);
 if(!bounds||!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)||!["raw","split"].includes(adjustment))throw new ChartHistoryError("Invalid chart history cursor or interval.",400);
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)throw new ChartHistoryError("Alpaca market data is not configured.",503);
 const url=new URL("https://data.alpaca.markets/v2/stocks/"+encodeURIComponent(symbol)+"/bars");
 url.search=new URLSearchParams({...bounds,sort:"desc",limit:String(chartHistoryPageSize),feed:"sip",adjustment}).toString();
 const response=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(8000),cache:"no-store"},fetcher);
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw new ChartHistoryError(response.status===429?"History rate limit reached. Try again in one minute.":"Older history is unavailable.",response.status===429?429:503);}
 const raw=await boundedChartJson(response),rows=raw?.bars===null?[]:raw?.bars;
 if(!Array.isArray(rows)||rows.length>chartHistoryPageSize)throw new ChartHistoryError("Invalid chart history response.",502);
 const parsed=parseBars(rows).filter(b=>Date.parse(b.timestamp)>=Date.parse(bounds.start)&&Date.parse(b.timestamp)<=Date.parse(bounds.end));
 const bars=verifiedStockBars(parsed).filter(b=>!/^[0-9]+[mh]$/.test(interval)||["regular","pre-market","after-hours"].includes(stockBarSession(b.timestamp)));
 // Advance on the oldest provider observation even when validation removes it.
 const nextBefore=nextHistoryCursor(parsed,bounds.start,Boolean(raw.next_page_token)||rows.length===chartHistoryPageSize);
 return {status:"ok",bars,nextBefore,source:"Alpaca delayed SIP historical bars"};
}
// Historical pages are immutable enough for a one-hour cache; do not repeat
// the request on the ten-second live polling path.
export const getChartHistoryPage=unstable_cache((symbol:string,interval:string,adjustment:string,before:string)=>fetchHistoryPage(symbol,interval,adjustment,before),["chart-history-page-v1"],{revalidate:3600});
