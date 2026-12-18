import type {MarketListing} from "./listing-browser";
import {NON_COMMON_SECURITY} from "./alpaca-movers";
import {isMultipliedFund} from "./multiplied-fund";
/** Worth a look: a real company's shares (no warrants, rights, units or geared funds), priced $1+, with $5M+ traded that session. */
const worthShowing=(row:MarketListing)=>!NON_COMMON_SECURITY.test(row.name)&&!isMultipliedFund(row.name)&&!row.etf&&(row.session?.close??0)>=1&&(row.session?.close??0)*(row.session?.volume??0)>=5e6;
/** The first five rows whose last-session change goes the asked way; junk and rows with no real change are skipped. */
export const topMoves=(page:{rows:MarketListing[]}|null,up:boolean)=>(page?.rows??[]).filter(row=>worthShowing(row)&&typeof row.session?.change==="number"&&Number.isFinite(row.session.change)&&(up?row.session.change>0:row.session.change<0)).slice(0,5);
