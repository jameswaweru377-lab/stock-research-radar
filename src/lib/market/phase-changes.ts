import {screenLifecycle,type SecFundamentalsFile} from "./sec-fundamentals";
import {heldBack} from "./sec-data-check";
import type {LifecyclePhase} from "../sec/lifecycle-phase";

/** Companies whose lifecycle phase moved between two weekly SEC frames files. Saved next to the
 * fundamentals file by the listings worker; the alert cron reads it for watchlist stocks. */
export type PhaseChange={symbol:string;from:LifecyclePhase;to:LifecyclePhase;reason:string};
export type PhaseChangesFile={version:1;fetchedAt:string;previousFetchedAt:string;fiscalYear:string;previousFiscalYear:string;changes:PhaseChange[]};
export const MAX_PHASE_CHANGES=20000;

/** Both sides are classified the same way, without the industry code; the alert checks the code
 * for the few watchlist stocks it names. A year with no phase on either side is not a change. */
export function phaseChanges(previous:SecFundamentalsFile,next:SecFundamentalsFile):PhaseChange[]{
 const out:PhaseChange[]=[];
 for(const [symbol,now] of Object.entries(next.byTicker)){
  const before=previous.byTicker[symbol];
  if(!before||heldBack(previous.checks?.[symbol])||heldBack(next.checks?.[symbol]))continue;
  const a=screenLifecycle(before,previous.fiscalYear,null),b=screenLifecycle(now,next.fiscalYear,null);
  if(a?.status!=="labelled"||b?.status!=="labelled"||!a.phase||!b.phase||a.phase===b.phase)continue;
  out.push({symbol,from:a.phase,to:b.phase,reason:b.reason});
  if(out.length>=MAX_PHASE_CHANGES)break;
 }
 return out.sort((x,y)=>x.symbol.localeCompare(y.symbol));
}

export function validPhaseChanges(file:unknown):file is PhaseChangesFile{
 const f=file as Partial<PhaseChangesFile>|null;
 return !!f&&f.version===1&&Number.isFinite(Date.parse(f.fetchedAt??""))&&Number.isFinite(Date.parse(f.previousFetchedAt??""))&&typeof f.fiscalYear==="string"&&typeof f.previousFiscalYear==="string"&&Array.isArray(f.changes)&&f.changes.length<=MAX_PHASE_CHANGES;
}
