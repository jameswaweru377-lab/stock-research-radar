import {analyzePatternTimeframes,type PatternEvidence} from "./classical-patterns";
import type {MomentumBar} from "./momentum-engine";
const M=60000;
export const EVALUATION_HORIZONS=[5,15,60] as const;
type Direction=PatternEvidence["direction"];
export type Mark={direction:Direction;mark:number|null};
export type ReplayEvidence=PatternEvidence&{marks:(number|null)[]};
export function forwardMark(bars:MomentumBar[],start:number,minutes:number):number|null{
 const window=bars.filter(b=>Date.parse(b.timestamp)>=start&&Date.parse(b.timestamp)<start+minutes*M);
 if(window.length!==minutes||window.some((b,i)=>Date.parse(b.timestamp)!==start+i*M||![b.open,b.close].every(n=>Number.isFinite(n)&&n>0)))return null;
 return window.at(-1)!.close/window[0].open-1;
}
export function summarizeMarks(marks:Mark[]){
 let matched=0,opposite=0,flat=0,missing=0,neutral=0,sum=0;
 for(const {direction,mark} of marks){
  if(direction==="neutral"){neutral++;continue;}
  if(mark===null||!Number.isFinite(mark)){missing++;continue;}
  const adjusted=mark*(direction==="bullish"?1:-1);sum+=adjusted;
  if(adjusted>0)matched++;else if(adjusted<0)opposite++;else flat++;
 }
 const measured=matched+opposite+flat;
 return {total:marks.length,measured,matched,opposite,flat,missing,neutral,directionalRate:measured?matched/measured:null,meanDirectedReturn:measured?sum/measured:null};
}
/** First occurrence per symbol, session, rule and frame. Avoid repeated overlapping hits. */
export function replayPatternSession(signalBars:MomentumBar[],referenceBars:MomentumBar[],start:number,end:number):ReplayEvidence[]{
 const used=new Set<string>(),results:ReplayEvidence[]=[];
 const session=signalBars.filter(b=>Date.parse(b.timestamp)>=start&&Date.parse(b.timestamp)+M<=end);
 const reference=referenceBars.filter(b=>Date.parse(b.timestamp)>=start&&Date.parse(b.timestamp)+M<=end);
 for(const bar of session){
  const now=Date.parse(bar.timestamp)+M;
  for(const hit of analyzePatternTimeframes(session,start,now).patterns){
   const key=hit.id+":"+hit.minutes;
   if(Date.parse(hit.closedAt)!==now||used.has(key))continue;
   used.add(key);results.push({...hit,marks:EVALUATION_HORIZONS.map(h=>forwardMark(reference,now,h))});
  }
 }
 return results;
}
