import {buildScannerObservations,selectScanCandidates,selectHistoryCandidates,MAX_CANDIDATES,MAX_DISCOVERY_CANDIDATES} from "./momentum-ingestion.server";
import {regularSessionBounds} from "./momentum-scan-slot";
import {buildMomentumInput} from "./momentum-input";
import {assessMomentum,type MomentumBar,type MomentumStage} from "./momentum-engine";
import type {HistoricalDailyBar,HistoricalMomentumSession} from "./momentum-baseline";
const MINUTE=60000;
import {measureForwardPath,type ForwardPath} from "./momentum-forward-path";
export {measureForwardPath,type ForwardPath} from "./momentum-forward-path";
export type ReplayRow=ForwardPath&{date:string;slot:string;symbol:string;stage:MomentumStage;score:number|null};
type Mode="legacy"|"coverage"|"movers"|"mixed";
type Sessions=Record<string,Record<string,MomentumBar[]>>;
type Daily=Record<string,HistoricalDailyBar[]>;
/** Intraday positive movers against the most recent completed prior day's close. */
export function rankCohortMovers(fresh:Record<string,MomentumBar>,priorClose:Record<string,number>,now:Date):string[]{
 return Object.entries(fresh).filter(([s,b])=>{
  const age=now.valueOf()-Date.parse(b.timestamp);
  return Number.isFinite(age)&&age>=MINUTE&&age<=3*MINUTE&&Number.isFinite(priorClose[s])&&priorClose[s]>0&&b.close>priorClose[s];
 }).sort(([a,x],[b,y])=>y.close/priorClose[b]-x.close/priorClose[a]||a.localeCompare(b)).map(([symbol])=>symbol);
}

/** Fixed-cohort, no-lookahead diagnostic. The legacy and coverage modes use the same discovery priority.
 * Mixed mode uses the separate activity-priority lane. Mover mode benchmarks same-session gainers within the cohort, not the full US SIP ranking.
 * Outcomes are mark movements, not executions; each signal stage is counted at most once per symbol/day.
 */
export function replayMomentumCohort(sessions:Sessions,daily:Daily,testDates:string[],symbols:string[],options:{mode?:Mode;outcomeSessions?:Sessions}={}){
 const mode=options.mode??"legacy",rows:ReplayRow[]=[],observations:ReplayRow[]=[];
 let slots=0,assessed=0,candidateCount=0,fullSlots=0;
 for(const date of testDates){
  const bounds=regularSessionBounds(date);if(!bounds)continue;
  const priorDates=Object.keys(sessions).filter(d=>d<date).sort().reverse().slice(0,7);
  const prior:Record<string,HistoricalMomentumSession[]>=Object.fromEntries(symbols.map(s=>[s,priorDates.flatMap(d=>{
   const b=regularSessionBounds(d);return b&&sessions[d]?.[s]?[{sessionDate:d,sessionStartTimestamp:new Date(b.start).toISOString(),bars:sessions[d][s]}]:[];
  })]));
  const priorClose=Object.fromEntries(symbols.map(s=>[s,(daily[s]??[]).find(b=>b.sessionDate===priorDates[0])?.close??0]));
  const lastSignals=new Map<string,number>(),seen=new Set<string>();
  for(let time=bounds.start+900000;time<bounds.end;time+=900000){
   slots++;const now=new Date(time);
   const current=Object.fromEntries(symbols.map(s=>[s,(sessions[date]?.[s]??[]).filter(b=>Date.parse(b.timestamp)+MINUTE<=time)]));
   const fresh=Object.fromEntries(symbols.flatMap(s=>current[s].length?[[s,current[s].at(-1)!]]:[]));
   const retained=[...lastSignals.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([symbol])=>symbol);
   const ranked=mode==="movers"?rankCohortMovers(fresh,priorClose,now).slice(0,MAX_DISCOVERY_CANDIDATES):selectScanCandidates(fresh,now,retained,mode==="coverage"||mode==="mixed"?MAX_DISCOVERY_CANDIDATES:MAX_CANDIDATES,mode==="mixed"?"mixed":"price");
   candidateCount+=Math.min(MAX_CANDIDATES,ranked.length);
   const candidates=mode==="legacy"?ranked:selectHistoryCandidates(ranked,current,now);
   let count=0;
   for(const o of buildScannerObservations(candidates,current,prior,daily,[],now).slice(0,MAX_CANDIDATES)){
    const input=buildMomentumInput({...o,now});
    if(input.status!=="ok")continue;
    assessed++;count++;
    const a=assessMomentum(input.input);
    if(!a.eligible)continue;
    const future=(options.outcomeSessions??sessions)[date]?.[o.symbol]??[];
    const row:ReplayRow={date,slot:now.toISOString(),symbol:o.symbol,stage:a.stage,score:a.score,...measureForwardPath(future,time)};
    observations.push(row);
    if(a.stage==="insufficient-data")continue;
    lastSignals.set(o.symbol,a.score??0);
    const key=o.symbol+":"+a.stage;
    if(!seen.has(key)){seen.add(key);rows.push(row);}
   }
   if(count===MAX_CANDIDATES)fullSlots++;
  }
 }
 return {slots,candidateCount,assessed,fullSlots,rows,observations};
}
