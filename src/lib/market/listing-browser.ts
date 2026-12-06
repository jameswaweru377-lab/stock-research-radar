import type {SessionFacts} from "../facts";
import type {SecListingAssociation} from "../sec/discovery-catalog";
export type MarketListing = Pick<SecListingAssociation,"symbol"|"name"|"exchange"> & {
 facts?:SessionFacts;
 session?: {date:string;close:number;change:number|null;volume:number;relativeVolume:number|null;averageDailyVolume?:number|null;gap?:number|null;sparkline?:number[];closes?:number[]};
 etf?:boolean;sector?:string;marketCap?:number;marketCapAsOf?:string;
};
export const MARKET_PAGE_SIZE=30;
/** Search the full cached catalog; quote requests are limited to the resulting page. */
export function pageMarketListings(records:readonly MarketListing[],query:string,requestedPage:number){
 const needle=query.trim().slice(0,80).toUpperCase();
 const matches=needle?records.filter(row=>row.symbol.includes(needle)||row.name.toUpperCase().includes(needle)||row.exchange.toUpperCase().includes(needle)):records;
 const matched=needle?[...matches].sort((a,b)=>Number(b.symbol===needle)-Number(a.symbol===needle)||Number(b.symbol.startsWith(needle))-Number(a.symbol.startsWith(needle))||a.symbol.localeCompare(b.symbol)):matches;
 const ordered=[...matched].sort((a,b)=>(b.session?.volume??-1)-(a.session?.volume??-1));
 const total=ordered.length,pages=Math.max(1,Math.ceil(total/MARKET_PAGE_SIZE));
 const page=Math.max(1,Math.min(pages,Number.isSafeInteger(requestedPage)?requestedPage:1));
 return {rows:ordered.slice((page-1)*MARKET_PAGE_SIZE,page*MARKET_PAGE_SIZE),total,pages,page};
}
