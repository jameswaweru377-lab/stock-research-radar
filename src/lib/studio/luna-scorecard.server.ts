import {fetchWithoutRedirect} from '../fetch-without-redirect';
import {parseBars} from '../market/chart-intervals';
import {readLunaHistory} from './luna-server';
import {eventDate,gradeLunaReviews,type DailyClose,type ScorecardResult} from './luna-scorecard';
export type {ScorecardResult} from './luna-scorecard';

export const scorecardLimits={maxSymbols:40,maxPages:4};
type Fetch=typeof fetchWithoutRedirect;

/** Daily closes from Alpaca's free IEX feed for the reviewed tickers plus SPY. Bounded to four pages. */
export async function dailyCloses(symbols:string[],start:Date,key:string,secret:string,fetcher:Fetch=fetchWithoutRedirect){
 const list=[...new Set([...symbols.slice(0,scorecardLimits.maxSymbols),'SPY'])];
 const out:Record<string,Map<string,number>>={};for(const s of list)out[s]=new Map();
 let page:string|undefined,pages=0;
 do{
  const u=new URL('https://data.alpaca.markets/v2/stocks/bars');
  for(const [k,v] of Object.entries({symbols:list.join(','),timeframe:'1Day',start:start.toISOString(),end:new Date().toISOString(),limit:'10000',feed:'iex',adjustment:'split',sort:'asc'}))u.searchParams.set(k,v);
  if(page)u.searchParams.set('page_token',page);
  const r=await fetcher(u,{headers:{'APCA-API-KEY-ID':key,'APCA-API-SECRET-KEY':secret,Accept:'application/json'},signal:AbortSignal.timeout(20000),cache:'no-store'});
  if(!r.ok)throw Error('Market data unavailable');
  const body=await r.json() as {bars?:Record<string,unknown>;next_page_token?:unknown};
  for(const s of list)for(const b of parseBars(body.bars?.[s])){const d=eventDate(b.timestamp);if(d)out[s].set(d,b.close);}
  page=typeof body.next_page_token==='string'&&body.next_page_token?body.next_page_token:undefined;pages++;
 }while(page&&pages<scorecardLimits.maxPages);
 const bars:Record<string,DailyClose[]>={};
 for(const [s,m] of Object.entries(out))bars[s]=[...m].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,close])=>({date,close}));
 return bars;
}

export async function lunaScorecard(fetcher?:Fetch):Promise<ScorecardResult>{
 const saved=await readLunaHistory();
 if(saved.status!=='ready')return {status:saved.status};
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)return {status:'unavailable'};
 const reviews=saved.reports.filter(r=>r&&Array.isArray(r.symbols)&&typeof r.publishedAt==='string');
 const symbols=[...new Set(reviews.flatMap(r=>r.symbols.slice(0,5)).filter(s=>/^[A-Z][A-Z0-9.-]{0,14}$/.test(s)))];
 const times=reviews.map(r=>Date.parse(r.publishedAt)).filter(Number.isFinite);
 if(!symbols.length||!times.length)return {status:'ready',history:saved.history,scorecard:gradeLunaReviews([],{}),asOf:new Date().toISOString()};
 const start=new Date(Math.min(...times)-14*86_400_000);
 const bars=await dailyCloses(symbols,start,key,secret,fetcher);
 return {status:'ready',history:saved.history,scorecard:gradeLunaReviews(reviews,bars),asOf:new Date().toISOString()};
}
