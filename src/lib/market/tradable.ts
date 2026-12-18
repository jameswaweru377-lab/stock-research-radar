import type {MarketListing} from "./listing-browser";
import {isMultipliedFund} from "./multiplied-fund";
/** Warrants, rights, preferred shares and debt notes: not ordinary shares, so not for this site's lists. */
export const untradable=(name:string)=>/\bwarrants?\b|\brights?\s*$|-\s*rights?\b|\bpreferred\b|\bnotes? due\b|\bdebentures?\b/i.test(name);
/** A mover worth showing: ordinary company, priced $1+, $5M+ traded, and a known company size of $300M+. Unknown size is left out. */
export const worthMover=(row:MarketListing)=>!untradable(row.name)&&!isMultipliedFund(row.name)&&!row.etf&&(row.session?.close??0)>=1&&(row.session?.close??0)*(row.session?.volume??0)>=5e6&&(row.marketCap??0)>=3e8;
