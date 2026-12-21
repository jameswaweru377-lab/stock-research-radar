import type {SessionFacts} from "../facts";
import type {SecListingAssociation} from "../sec/discovery-catalog";
export type MarketListing = Pick<SecListingAssociation,"symbol"|"name"|"exchange"> & {
 facts?:SessionFacts;
 session?: {date:string;close:number;change:number|null;volume:number;relativeVolume:number|null;averageDailyVolume?:number|null;gap?:number|null;sparkline?:number[];closes?:number[]};
 etf?:boolean;sector?:string;marketCap?:number;marketCapAsOf?:string;
 /** SEC industry code (SIC) and its name, from the company's SEC filing record. */
 industry?:{sic:string;description:string};
};
export const MARKET_PAGE_SIZE=30;
/** Rows shown per page on Markets; stored snapshot pages stay 30 rows. */
export const MARKET_VIEW_SIZE=10;
export type ListingFilters={kind:"all"|"stocks"|"etfs";sector:string;cap:"all"|"mega"|"large"|"mid"|"small"|"micro"};
export const defaultListingFilters:ListingFilters={kind:"all",sector:"",cap:"all"};
export const marketCaps=[["all","All"],["mega","$200B+"],["large","$10B–$200B"],["mid","$2B–$10B"],["small","$300M–$2B"],["micro","Below $300M"]] as const;
export function parseListingFilters(raw:Record<string,unknown>):ListingFilters{
 return {kind:raw.kind==="stocks"||raw.kind==="etfs"?raw.kind:"all",sector:typeof raw.sector==="string"?raw.sector.trim().slice(0,80):"",cap:marketCaps.find(([key])=>key===raw.cap)?.[0]??"all"};
}
export function listingFilterParams(filters:ListingFilters){return {...(filters.kind!=="all"?{kind:filters.kind}:{}),...(filters.sector?{sector:filters.sector}:{}),...(filters.cap!=="all"?{cap:filters.cap}:{})};}
export function matchesListingFilters(row:Pick<MarketListing,"etf"|"sector"|"marketCap">,f:ListingFilters){
 if(f.kind==="stocks"&&row.etf===true||f.kind==="etfs"&&row.etf!==true)return false;
 if(f.sector&&row.sector!==f.sector)return false;
 if(f.cap==="all")return true;
 const v=row.marketCap;
 if(row.etf||v==null||!Number.isFinite(v)||v<=0)return false;
 return f.cap===(v>=200e9?"mega":v>=10e9?"large":v>=2e9?"mid":v>=300e6?"small":"micro");
}
/** Search the full cached catalog; quote requests are limited to the resulting page. */
export const listingSortKeys=["marketCap","volume","change","relativeVolume","price","symbol"] as const;
export type ListingSortKey=typeof listingSortKeys[number];
export type ListingSort={key:ListingSortKey;asc:boolean};
export const defaultListingSort:ListingSort={key:"volume",asc:false};
/** The Markets directory opens at the largest known companies, not the busiest trades. */
export const marketsDirectorySort:ListingSort={key:"marketCap",asc:false};
export const marketCapitalization=(row:MarketListing)=>!row.etf&&typeof row.marketCap==="number"&&Number.isFinite(row.marketCap)&&row.marketCap>0?row.marketCap:null;
export function parseListingSort(by:unknown,dir:unknown):ListingSort{
 const key=listingSortKeys.find(k=>k===by);
 return key?{key,asc:dir==="asc"}:defaultListingSort;
}
const sortValue=(row:MarketListing,key:ListingSortKey):number|string|null=>key==="symbol"?row.symbol:
 key==="marketCap"?marketCapitalization(row):key==="volume"?row.session?.volume??null:key==="change"?row.session?.change??null:key==="relativeVolume"?row.session?.relativeVolume??null:row.session?.close??null;
/** How closely a ticker matches a search: 0 exact, 1 starts with it, 2 anything else (or no search). */
export const searchRank=(symbol:string,needle:string)=>{const n=needle.trim().toUpperCase(),s=symbol.toUpperCase();return !n?2:s===n?0:s.startsWith(n)?1:2;};
/** Search the full cached catalog; quote requests are limited to the resulting page.
 * Sorting by any column keeps rows without a value at the end in both directions. */
export function orderMarketListings<T extends MarketListing>(records:readonly T[],query:string,sort:ListingSort,filters:ListingFilters=defaultListingFilters){
 const needle=query.trim().slice(0,80).toUpperCase();
 const eligible=Object.keys(listingFilterParams(filters)).length?records.filter(row=>matchesListingFilters(row,filters)):records;
 const matches=needle?eligible.filter(row=>row.symbol.includes(needle)||row.name.toUpperCase().includes(needle)||row.exchange.toUpperCase().includes(needle)):eligible;
 const sign=sort.asc?1:-1;
 const byColumn=(a:MarketListing,b:MarketListing)=>{const x=sortValue(a,sort.key),y=sortValue(b,sort.key);
  if(x===null||(typeof x==="number"&&!Number.isFinite(x)))return y===null||(typeof y==="number"&&!Number.isFinite(y))?(sort.key==="marketCap"?a.symbol.localeCompare(b.symbol):0):1;
  if(y===null||(typeof y==="number"&&!Number.isFinite(y)))return -1;
  return sign*(typeof x==="string"?x.localeCompare(String(y)):x-(y as number))||a.symbol.localeCompare(b.symbol);};
 // A search shows the exact ticker first, then tickers that start with it, then other matches; the chosen column orders each group.
 return [...matches].sort((a,b)=>(needle?searchRank(a.symbol,needle)-searchRank(b.symbol,needle):0)||byColumn(a,b));
}
export function pageMarketListings(records:readonly MarketListing[],query:string,requestedPage:number,sort:ListingSort=defaultListingSort,filters:ListingFilters=defaultListingFilters){
 const ordered=orderMarketListings(records,query,sort,filters);
 const total=ordered.length,pages=Math.max(1,Math.ceil(total/MARKET_PAGE_SIZE));
 const page=Math.max(1,Math.min(pages,Number.isSafeInteger(requestedPage)?requestedPage:1));
 return {rows:ordered.slice((page-1)*MARKET_PAGE_SIZE,page*MARKET_PAGE_SIZE),total,pages,page};
}
/** Rows per page that fit the reader's screen: 10 at least (the first screen), 30 at most (one stored page). */
export const clampRows=(value:unknown)=>{const n=Math.floor(Number(value));return Number.isFinite(n)?Math.min(MARKET_PAGE_SIZE,Math.max(MARKET_VIEW_SIZE,n)):MARKET_VIEW_SIZE;};
/** Where page `page` of `size` rows sits inside the 30-row stored pages: which stored page it starts in, how far in, and whether it spills into the next. */
export const viewWindow=(page:number,size:number)=>{const start=(Math.max(1,page)-1)*size;return {first:Math.floor(start/MARKET_PAGE_SIZE)+1,offset:start%MARKET_PAGE_SIZE,spills:start%MARKET_PAGE_SIZE+size>MARKET_PAGE_SIZE};};
