import type {SessionFacts} from "../facts";
import type {SecListingAssociation} from "../sec/discovery-catalog";
export type MarketListing = Pick<SecListingAssociation,"symbol"|"name"|"exchange"> & {
 facts?:SessionFacts;
 session?: {date:string;close:number;change:number|null;volume:number;relativeVolume:number|null;averageDailyVolume?:number|null;gap?:number|null;sparkline?:number[];closes?:number[]};
 etf?:boolean;sector?:string;marketCap?:number;marketCapAsOf?:string;
};
export const MARKET_PAGE_SIZE=30;
/** Search the full cached catalog; quote requests are limited to the resulting page. */
export const listingSortKeys=["volume","change","relativeVolume","price","symbol"] as const;
export type ListingSortKey=typeof listingSortKeys[number];
export type ListingSort={key:ListingSortKey;asc:boolean};
export const defaultListingSort:ListingSort={key:"volume",asc:false};
export function parseListingSort(by:unknown,dir:unknown):ListingSort{
 const key=listingSortKeys.find(k=>k===by);
 return key?{key,asc:dir==="asc"}:defaultListingSort;
}
const sortValue=(row:MarketListing,key:ListingSortKey):number|string|null=>key==="symbol"?row.symbol:
 key==="volume"?row.session?.volume??null:key==="change"?row.session?.change??null:key==="relativeVolume"?row.session?.relativeVolume??null:row.session?.close??null;
/** Search the full cached catalog; quote requests are limited to the resulting page.
 * Sorting by any column keeps rows without a value at the end in both directions. */
export function pageMarketListings(records:readonly MarketListing[],query:string,requestedPage:number,sort:ListingSort=defaultListingSort){
 const needle=query.trim().slice(0,80).toUpperCase();
 const matches=needle?records.filter(row=>row.symbol.includes(needle)||row.name.toUpperCase().includes(needle)||row.exchange.toUpperCase().includes(needle)):records;
 const matched=needle?[...matches].sort((a,b)=>Number(b.symbol===needle)-Number(a.symbol===needle)||Number(b.symbol.startsWith(needle))-Number(a.symbol.startsWith(needle))||a.symbol.localeCompare(b.symbol)):matches;
 const sign=sort.asc?1:-1;
 const ordered=[...matched].sort((a,b)=>{const x=sortValue(a,sort.key),y=sortValue(b,sort.key);
  if(x===null||(typeof x==="number"&&!Number.isFinite(x)))return y===null||(typeof y==="number"&&!Number.isFinite(y))?0:1;
  if(y===null||(typeof y==="number"&&!Number.isFinite(y)))return -1;
  return sign*(typeof x==="string"?x.localeCompare(String(y)):x-(y as number))||a.symbol.localeCompare(b.symbol);});
 const total=ordered.length,pages=Math.max(1,Math.ceil(total/MARKET_PAGE_SIZE));
 const page=Math.max(1,Math.min(pages,Number.isSafeInteger(requestedPage)?requestedPage:1));
 return {rows:ordered.slice((page-1)*MARKET_PAGE_SIZE,page*MARKET_PAGE_SIZE),total,pages,page};
}
