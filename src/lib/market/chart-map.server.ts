import {cachedMapValue} from "./chart-map-cache.server";
import {fetchWithoutRedirect} from "../fetch-without-redirect";
import {boundedChartJson} from "./chart-history-page.server";
import {parseBars,type ChartBar} from "./chart-intervals";
import {validCryptoPair} from "./crypto-market";
import {lastCompletedSipSession,marketSessionTradingDate,previousMarketSessionDate} from "../studio/market-session";
import {mapDate,previousLevels,relativeVolume,volumeBaseline,type ChartMapReading} from "./chart-map";

const day=86400000;
const shift=(date:string,days:number)=>new Date(Date.parse(date+"T12:00:00Z")+days*day).toISOString().slice(0,10);
function previousDates(date:string,crypto:boolean){
 const dates:string[]=[];
 let next=date;
 for(let i=0;i<10;i++){
  const prior=crypto?shift(next,-1):previousMarketSessionDate(new Date(next+"T12:00:00Z"));
  if(!prior)break;
  dates.push(prior);next=prior;
 }
 return dates;
}
async function provider(symbol:string,interval:string,adjustment:string,start:string,end:string,limit:number,fetcher:typeof fetch=fetch):Promise<ChartBar[]>{
 const crypto=validCryptoPair(symbol),key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)throw Error("Market data unavailable");
 const url=new URL(crypto?"https://data.alpaca.markets/v1beta3/crypto/us/bars":"https://data.alpaca.markets/v2/stocks/"+encodeURIComponent(symbol)+"/bars");
 url.search=new URLSearchParams({timeframe:interval.slice(0,-1)+"Min",start,end,limit:String(limit),sort:"asc",...(crypto?{symbols:symbol}:{feed:"sip",adjustment})}).toString();
 const response=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(8000),cache:"no-store"},fetcher);
 if(!response.ok){await response.body?.cancel();throw Error("Map history unavailable");}
 const payload=await boundedChartJson(response,1_500_000),rows=crypto?payload.bars?.[symbol]:payload.bars;
 if(payload.next_page_token||!Array.isArray(rows)||rows.length>limit)throw Error("Incomplete map history");
 return parseBars(rows);
}
// One symbol and adjustment; previous sessions are immutable for the day.
// Five-minute volume buckets are sufficient for an explicitly timestamped same-time comparison.
const historyCached=(symbol:string,adjustment:string,date:string)=>cachedMapValue(["history-v1",symbol,adjustment,date],86400,async()=>{
 const crypto=validCryptoPair(symbol),dates=previousDates(date,crypto);
 if(!dates.length)return {previous:[],baseline:[]};
 const start=dates.at(-1)!+"T00:00:00Z",end=new Date(Date.parse(date+"T00:00:00Z")+(crypto?0:4*3600000)-1).toISOString();
 const bars=await provider(symbol,"5m",adjustment,start,end,6000);
 return {previous:previousLevels(bars,dates[0],crypto),baseline:volumeBaseline(bars,dates,crypto)};
});
const currentCached=(symbol:string,interval:string,adjustment:string,date:string,boundary:number)=>cachedMapValue(["current-v1",symbol,interval,adjustment,date,boundary],300,async()=>{
 const start=date+"T00:00:00Z",end=new Date(boundary-1).toISOString();
 if(Date.parse(start)>=boundary)return [];
 const crypto=validCryptoPair(symbol);
 const bars=await provider(symbol,interval,adjustment,start,end,2000);
 return bars.filter(b=>mapDate(b.timestamp,crypto)===date&&Date.parse(b.timestamp)+Number(interval.slice(0,-1))*60000<=boundary);
});
export async function getChartMap(symbol:string,interval:string,adjustment:string,now=Date.now()):Promise<ChartMapReading>{
 const crypto=validCryptoPair(symbol),date=crypto?new Date(now).toISOString().slice(0,10):marketSessionTradingDate(new Date(now))??lastCompletedSipSession(new Date(now));
 if(!date)throw Error("Session unavailable");
 const cutoff=Math.floor((now-(crypto?0:900000))/300000)*300000;
 const boundary=crypto?cutoff:Math.min(cutoff,Date.parse(shift(date,1)+"T01:00:00Z"));
 // 15m chart uses 15-minute current observations; RVol always uses a separate
 // cached five-minute view so the baseline and current feed/time buckets match.
 const currentPromise=currentCached(symbol,interval,adjustment,date,boundary);
 const [history,current,volume]=await Promise.all([historyCached(symbol,adjustment,date).catch(()=>({previous:[],baseline:[]})),currentPromise,(interval==="5m"?currentPromise:currentCached(symbol,"5m",adjustment,date,boundary)).catch(()=>[])]);
 const rvol=relativeVolume(volume,history.baseline,date,crypto,boundary);
 return {date,bars:current,previous:history.previous,rvol:rvol?.ratio??null,volumeAsOf:rvol?.asOf??null,source:crypto?"Alpaca US crypto":"Alpaca SIP · ≥15 min delayed",asOf:new Date(boundary).toISOString()};
}
