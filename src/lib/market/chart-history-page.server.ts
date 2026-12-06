import {unstable_cache} from "next/cache";
import {fetchWithoutRedirect} from "../fetch-without-redirect";
import {parseBars} from "./chart-intervals";
import {validCryptoPair} from "./crypto-market";
import {chartHistoryPageSize,historyPageBounds,nextHistoryCursor,type ChartHistoryPage} from "./chart-history-page";
import {verifiedStockBars} from "./stock-chart-feed";
import {stockBarSession} from "./stock-chart-session";

export class ChartHistoryError extends Error {
 constructor(message:string,readonly status:number){super(message);}
}
/** Bound decoded response bytes as well as the provider's row count. */
export async function boundedChartJson(response:Response,maxBytes=1_000_000){
 if(!response.body||Number(response.headers.get("content-length"))>maxBytes){await response.body?.cancel();throw new ChartHistoryError("Oversized chart history response.",502);}
 const reader=response.body.getReader(),decoder=new TextDecoder();let size=0,text="";
 try{for(;;){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>maxBytes){await reader.cancel();throw new ChartHistoryError("Oversized chart history response.",502);}text+=decoder.decode(item.value,{stream:true});}return JSON.parse(text+decoder.decode());}
 finally{reader.releaseLock();}
}
export async function fetchHistoryPage(symbol:string,interval:string,adjustment:string,before:string,fetcher:typeof fetch=fetch,now=Date.now()):Promise<ChartHistoryPage>{
 const bounds=historyPageBounds(symbol,interval,before,now),crypto=validCryptoPair(symbol);
 if(!bounds||(!crypto&&!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol))||!["raw","split"].includes(adjustment))throw new ChartHistoryError("Invalid chart history cursor or interval.",400);
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)throw new ChartHistoryError("Alpaca market data is not configured.",503);
 const url=new URL(crypto?"https://data.alpaca.markets/v1beta3/crypto/us/bars":"https://data.alpaca.markets/v2/stocks/"+encodeURIComponent(symbol)+"/bars");
 url.search=new URLSearchParams({...bounds,sort:"desc",limit:String(chartHistoryPageSize),...(crypto?{symbols:symbol}:{feed:"sip",adjustment})}).toString();
 const response=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(8000),cache:"no-store"},fetcher);
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw new ChartHistoryError(response.status===429?"History rate limit reached. Try again in one minute.":"Older history is unavailable.",response.status===429?429:503);}
 const raw=await boundedChartJson(response),rows=crypto&&raw?.bars&&typeof raw.bars==="object"?raw.bars[symbol]??[]:raw?.bars===null?[]:raw?.bars;
 if(!Array.isArray(rows)||rows.length>chartHistoryPageSize)throw new ChartHistoryError("Invalid chart history response.",502);
 const parsed=parseBars(rows).filter(b=>Date.parse(b.timestamp)>=Date.parse(bounds.start)&&Date.parse(b.timestamp)<=Date.parse(bounds.end));
 const bars=crypto?parsed:verifiedStockBars(parsed).filter(b=>!/^[0-9]+[mh]$/.test(interval)||["regular","pre-market","after-hours"].includes(stockBarSession(b.timestamp)));
 // Advance on the oldest provider observation even when validation removes it.
 const nextBefore=nextHistoryCursor(parsed,bounds.start,Boolean(raw.next_page_token)||rows.length===chartHistoryPageSize);
 return {status:"ok",bars,nextBefore,source:crypto?"Alpaca US crypto historical bars":"Alpaca delayed SIP historical bars"};
}
// Historical pages are immutable enough for a one-hour cache; do not repeat
// the request on the ten-second live polling path.
export const getChartHistoryPage=unstable_cache((symbol:string,interval:string,adjustment:string,before:string)=>fetchHistoryPage(symbol,interval,adjustment,before),["chart-history-page-v1"],{revalidate:3600});
