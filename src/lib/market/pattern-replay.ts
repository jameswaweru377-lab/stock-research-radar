import {analyzePatternTimeframes,type PatternEvidence} from "./classical-patterns";
import {classifyPatternAgreement,type PatternDirection} from "./pattern-agreement";
import {analyzeClosedBars} from "./momentum-paper-engine";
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


export const AGREEMENT_RULES=["any-pattern","no-conflict","cross-family","cross-timeframe","corroborated-pattern","pattern-and-strategy"] as const;
export type AgreementRule=typeof AGREEMENT_RULES[number];
export type AgreementReplayEvidence={rule:AgreementRule;direction:PatternDirection;closedAt:string;marks:(number|null)[]};
/** Freeze all six candidates. First occurrence per rule, direction, symbol and session. No future reference can enter detection. */
export function replayPatternAgreementSession(signalBars:MomentumBar[],referenceBars:MomentumBar[],warmup:MomentumBar[],start:number,end:number):AgreementReplayEvidence[]{
 const session=signalBars.filter(b=>Date.parse(b.timestamp)>=start&&Date.parse(b.timestamp)+M<=end);
 const reference=referenceBars.filter(b=>Date.parse(b.timestamp)>=start&&Date.parse(b.timestamp)+M<=end);
 const used=new Set<string>(),results:AgreementReplayEvidence[]=[];
 for(const b of session){
  const now=Date.parse(b.timestamp)+M,context=analyzePatternTimeframes(session,start,now);
  if(Date.parse(context.closedAt??"")!==now)continue;
  const agreement=classifyPatternAgreement(context,now);
  if(!agreement.freshDirections.length)continue;
  const marks=EVALUATION_HORIZONS.map(h=>forwardMark(reference,now,h));
  const emit=(rule:AgreementRule,direction:PatternDirection)=>{
   const key=rule+":"+direction;if(used.has(key))return;used.add(key);
   results.push({rule,direction,closedAt:new Date(now).toISOString(),marks});
  };
  for(const direction of agreement.freshDirections)emit("any-pattern",direction);
  if(agreement.direction!=="bullish"&&agreement.direction!=="bearish")continue;
  const direction=agreement.direction;
  emit("no-conflict",direction);
  if(agreement.crossFamily)emit("cross-family",direction);
  if(agreement.crossTimeframe)emit("cross-timeframe",direction);
  if(agreement.crossFamily||agreement.crossTimeframe)emit("corroborated-pattern",direction);
  const f=analyzeClosedBars(session,warmup,new Date(start).toISOString(),now);
  if(f&&Date.parse(f.closedAt)===now&&f[direction].length&&f[direction==="bullish"?"bearish":"bullish"].length===0)emit("pattern-and-strategy",direction);
 }
 return results;
}
/** Signed price change exceeding an illustrative 20 bps round-trip allowance, not executable profit. */
export function summarizeAgreementMarks(marks:Mark[]){
 const result=summarizeMarks(marks);
 const afterCostMatched=marks.filter(m=>m.direction!=="neutral"&&m.mark!==null&&Number.isFinite(m.mark)&&m.mark*(m.direction==="bullish"?1:-1)>.002).length;
 return {...result,afterCostMatched,afterCostRate:result.measured?afterCostMatched/result.measured:null};
}
