import {unstable_cache} from "next/cache";
import {fetchWithoutRedirect} from "../fetch-without-redirect";
import {parseBars} from "./chart-intervals";
import {verifiedStockBars} from "./stock-chart-feed";
import {boundedChartJson,ChartHistoryError} from "./chart-history-page.server";
import {extendedHoursWindow,extendedObservation,filterExtendedBars,type ExtendedHoursReading} from "./extended-hours";
type Window=NonNullable<ReturnType<typeof extendedHoursWindow>>;

export async function readExtendedHours(symbol:string,window:Window,fetcher:typeof fetch=fetch):Promise<ExtendedHoursReading>{
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol))throw new ChartHistoryError("Invalid symbol.",400);
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)throw new ChartHistoryError("Market feed not configured.",503);
 const url=new URL("https://data.alpaca.markets/v2/stocks/"+encodeURIComponent(symbol)+"/bars");
 // Two sessions at 1m max ~1350 observations; never scan a universe.
 url.search=new URLSearchParams({feed:"sip",timeframe:"1Min",adjustment:"split",sort:"asc",limit:"2000",start:window.start,end:window.end}).toString();
 const res=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(7500),cache:"no-store"},fetcher);
 if(!res.ok){await res.body?.cancel().catch(()=>{});throw new ChartHistoryError("Delayed extended-hours history unavailable.",res.status===429?429:503);}
 const raw=await boundedChartJson(res);
 const rows=raw.bars===null?[]:raw.bars;
 if(!Array.isArray(rows)||rows.length>2000||raw.next_page_token)throw new ChartHistoryError("Incomplete extended-hours history.",502);
 const bars=filterExtendedBars(verifiedStockBars(parseBars(rows)).filter(b=>b.timestamp>=window.start&&Date.parse(b.timestamp)<=Date.parse(window.end)),window.session,window.premarket);
 return {status:"ok",symbol,session:window.session,bars,observation:extendedObservation(bars,window.session,window.premarket),source:"Alpaca SIP · ≥15-minute delayed extended-hours bars"};
}
// Completed close window is stable across closed hours. Active session
// requests share the same minute boundary and are refreshed no more than once/minute.
const cached=unstable_cache((symbol:string,window:Window)=>readExtendedHours(symbol,window),["stock-extended-hours-v1"],{revalidate:60});
export function getExtendedHours(symbol:string,session:string,now=new Date()){
 const window=extendedHoursWindow(session,now);
 if(!window)throw new ChartHistoryError("The latest completed SIP session is required.",400);
 return cached(symbol,window);
}
