import type {ChartBar} from "./chart-intervals";
import {advanceEpisode,initialEpisodeState} from "./technical-episodes";
import {assessQuality,assessRollingQuality,QUALITY_VERSION,ROLLING_QUALITY_VERSION,type QualityResult} from "./technical-quality";
import {simulateTechnicalOutcome,type Outcome} from "./technical-replay";
export type QualityEntry={id:string;symbol:string;detectedAt:string;quality:QualityResult;outcome:Outcome|null};
export function replayQualitySession(bars:ChartBar[],options:{symbol:string;sessionStart:string;spreadBps:number;costBpsPerSide:number;horizon:number;rolling?:boolean}):QualityEntry[]{
 if(!Number.isFinite(Date.parse(options.sessionStart))||bars.length>390||!bars.length||(!options.rolling&&Date.parse(bars[0].timestamp)!==Date.parse(options.sessionStart))||Date.parse(bars[0].timestamp)<Date.parse(options.sessionStart)||bars.some((b,i)=>!Number.isFinite(Date.parse(b.timestamp))||(i>0&&Date.parse(b.timestamp)<=Date.parse(bars[i-1].timestamp))))return [];
 let state=initialEpisodeState();const entries:QualityEntry[]=[];
 for(let i=59;i<bars.length;i++){
  const quality=(options.rolling?assessRollingQuality:assessQuality)(bars.slice(0,i+1),options.spreadBps),eligible=!!quality.direction&&quality.stop!==null&&!quality.reasons.length;
  const detectedAt=new Date(Date.parse(bars[i].timestamp)+60000).toISOString();
  const next=advanceEpisode(state,{at:Date.parse(detectedAt),direction:quality.direction,stage:eligible?"confirmed":"none",price:bars[i].close,invalidation:quality.stop,eligible});state=next.state;
  const entry=next.events.find(e=>e.kind==="entry");if(!entry||!quality.direction)continue;
  const risk=Math.abs(bars[i].close-entry.invalidation),target=bars[i].close+(quality.direction==="bullish"?1:-1)*2*risk;
  entries.push({id:[options.symbol,options.rolling?ROLLING_QUALITY_VERSION:QUALITY_VERSION,entry.episodeId].join(":"),symbol:options.symbol,detectedAt,quality,outcome:simulateTechnicalOutcome(bars,i,quality.direction,entry.invalidation,target,options.horizon,options.costBpsPerSide)});
 }
 return entries;
}
/** Conservative sample gate: no automatic promotion even when these checks pass. */
export function qualityQualification(metrics:{sessions:number;symbols:number;observations:number;expectancyPct:number|null;profitFactor:number|null;stressExpectancyPct:number|null}){
 return [metrics.sessions,metrics.symbols,metrics.observations].every(Number.isSafeInteger)&&metrics.sessions>=60&&metrics.symbols>=100&&metrics.observations>=500&&metrics.expectancyPct!==null&&Number.isFinite(metrics.expectancyPct)&&metrics.expectancyPct>0&&metrics.profitFactor!==null&&Number.isFinite(metrics.profitFactor)&&metrics.profitFactor>=1.5&&metrics.stressExpectancyPct!==null&&Number.isFinite(metrics.stressExpectancyPct)&&metrics.stressExpectancyPct>0;
}
