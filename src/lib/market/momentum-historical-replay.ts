import {buildScannerObservations,selectScanCandidates} from "./momentum-ingestion.server";
import {regularSessionBounds} from "./momentum-scan-slot";
import {buildMomentumInput} from "./momentum-input";
import {assessMomentum,type MomentumBar} from "./momentum-engine";
import type {HistoricalDailyBar,HistoricalMomentumSession} from "./momentum-baseline";

/** Fixed-cohort, no-lookahead diagnostic. Outcome is a marked return, not a trade or fill. */
export function replayMomentumCohort(sessions:Record<string,Record<string,MomentumBar[]>>,daily:Record<string,HistoricalDailyBar[]>,testDates:string[],symbols:string[]){
 const rows:{date:string;symbol:string;stage:string;score:number|null;mark5:number|null;mark15:number|null}[]=[];
 let slots=0,assessed=0,candidateCount=0;
 for(const date of testDates){
  const bounds=regularSessionBounds(date);if(!bounds)continue;
  const priorDates=Object.keys(sessions).filter(d=>d<date).sort().reverse().slice(0,7);
  const prior:Record<string,HistoricalMomentumSession[]>=Object.fromEntries(symbols.map(s=>[s,priorDates.flatMap(d=>{
   const b=regularSessionBounds(d);return b&&sessions[d]?.[s]?[{sessionDate:d,sessionStartTimestamp:new Date(b.start).toISOString(),bars:sessions[d][s]}]:[];
  })]));
  for(let time=bounds.start+900000;time<bounds.end;time+=900000){
   slots++;const now=new Date(time);
   const current=Object.fromEntries(symbols.map(s=>[s,(sessions[date]?.[s]??[]).filter(b=>Date.parse(b.timestamp)+60000<=time)]));
   const fresh=Object.fromEntries(symbols.flatMap(s=>current[s].length?[[s,current[s].at(-1)!]]:[]));
   const candidates=selectScanCandidates(fresh,now);candidateCount+=candidates.length;
   for(const o of buildScannerObservations(candidates,current,prior,daily,[],now)){
    const input=buildMomentumInput({...o,now});
    if(input.status!=="ok")continue;
    assessed++;const a=assessMomentum(input.input);
    if(!a.eligible||a.stage==="insufficient-data")continue;
    const mark=o.sessionBars.at(-1)!;
    const future=(minutes:number)=>{const closeAt=Date.parse(mark.timestamp)+minutes*60000;const bar=sessions[date][o.symbol].find(b=>Date.parse(b.timestamp)===closeAt);return bar?bar.close/mark.close-1:null;};
    rows.push({date,symbol:o.symbol,stage:a.stage,score:a.score,mark5:future(5),mark15:future(15)});
   }
  }
 }
 return {slots,candidateCount,assessed,rows};
}
