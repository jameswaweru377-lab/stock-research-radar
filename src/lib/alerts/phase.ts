import type {AlertRow} from "./delivery";
import type {History} from "./engine";
import {isFinancialSic,PHASE_LABEL} from "../sec/lifecycle-phase";
import type {PhaseChangesFile} from "../market/phase-changes";

/** A watchlist stock whose lifecycle phase moved in this week's SEC annual figures.
 * Moves into decline come first. Research context, never a buy or sell instruction. */
export const PHASE_PER_RUN=5;
const FRESH_MS=8*86400000;
const symbolOk=(s:string)=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(s);
export type PhaseListing={symbol:string;name?:string;industry?:{sic?:string|null}|null};

export function phaseAlerts(now:Date,file:PhaseChangesFile|null,watchlist:string[],listings:PhaseListing[],history:History[]):AlertRow[]{
 if(!file)return [];
 const age=now.valueOf()-Date.parse(file.fetchedAt);
 if(!(age>=0&&age<=FRESH_MS))return [];
 const tracked=new Set(watchlist.filter(symbolOk)),bySymbol=new Map(listings.map(l=>[l.symbol,l]));
 const seen=new Set(history.map(h=>h.dedupe_key)),out:AlertRow[]=[];
 const moves=file.changes.filter(c=>tracked.has(c.symbol)).sort((a,b)=>Number(b.to==="decline")-Number(a.to==="decline")||a.symbol.localeCompare(b.symbol));
 for(const c of moves){
  const listing=bySymbol.get(c.symbol);
  // No listing row means the industry code cannot be checked; banks and insurers are not labelled.
  if(!listing||isFinancialSic(listing.industry?.sic))continue;
  const key="phase:"+c.symbol+":"+c.from+":"+c.to+":"+file.fetchedAt.slice(0,10);
  if(seen.has(key))continue;
  const from=PHASE_LABEL[c.from],to=PHASE_LABEL[c.to],name=listing.name?.trim()||c.symbol;
  out.push({kind:"watchlist-move",symbol:c.symbol,
   title:c.to==="decline"?c.symbol+" moved into decline":c.symbol+" moved to "+to.toLowerCase(),
   body:name+"'s lifecycle phase moved from "+from.toLowerCase()+" to "+to.toLowerCase()+" in this week's SEC annual figures ("+file.fiscalYear+"). "+c.reason+" Research context, not a buy or sell signal. Have a look.",
   url:"/stocks/"+c.symbol+"?tab=financials",dedupe_key:key,
   data:{source:"SEC frames",asOf:file.fetchedAt,signal:"phase",from:c.from,to:c.to,fiscalYear:file.fiscalYear}});
  seen.add(key);
  if(out.length>=PHASE_PER_RUN)break;
 }
 return out;
}
