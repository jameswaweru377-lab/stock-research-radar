import type {MarketListing} from "./listing-browser";
/** The first three rows whose last-session change goes the asked way; rows with no real change are skipped. */
export const topMoves=(page:{rows:MarketListing[]}|null,up:boolean)=>(page?.rows??[]).filter(row=>typeof row.session?.change==="number"&&Number.isFinite(row.session.change)&&(up?row.session.change>0:row.session.change<0)).slice(0,3);
