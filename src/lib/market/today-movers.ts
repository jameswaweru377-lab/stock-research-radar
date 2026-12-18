import type {MarketListing} from "./listing-browser";
import {worthMover} from "./tradable";
/** The first five rows whose last-session change goes the asked way; rows that fail the shared mover rule or have no real change are skipped. */
export const topMoves=(page:{rows:MarketListing[]}|null,up:boolean)=>(page?.rows??[]).filter(row=>worthMover(row)&&typeof row.session?.change==="number"&&Number.isFinite(row.session.change)&&(up?row.session.change>0:row.session.change<0)).slice(0,5);
