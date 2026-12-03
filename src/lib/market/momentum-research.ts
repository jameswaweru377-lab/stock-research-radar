/** Prospective closed-bar research, independent of trading actions. */
import {analyzeClosedBars} from "./momentum-paper-engine";
import {analyzePatternTimeframes,PATTERN_NAMES} from "./classical-patterns";
import {assessGateEvidence,GATES,type Gate} from "./strategy-calibration";
import type {MomentumBar} from "./momentum-engine";
export const RESEARCH_STRATEGIES=["volume-breakout","ema-pullback","fair-value-gap","liquidity-sweep","macd-cross"] as const;
export const RESEARCH_RULES=[...RESEARCH_STRATEGIES,...Object.keys(PATTERN_NAMES).flatMap(id=>[1,5].map(m=>id+":"+m))];
export type ResearchEvidence={rule:string;direction:"bullish"|"bearish"|"neutral";gates:Gate[]};
export type ResearchSnapshot={symbol:string;asOf:string;evidence:ResearchEvidence[]};
export type ResearchSummary={rule:string;direction:ResearchEvidence["direction"];observed:number;measured:number;matched:number;afterCostMatched:number;pending:number;missing:number};
export function collectResearchSnapshot(symbol:string,current:MomentumBar[],warmup:MomentumBar[],start:string,now:number):ResearchSnapshot|null{
 const f=analyzeClosedBars(current,warmup,start,now);
 const context=analyzePatternTimeframes(current,Date.parse(start),now);
 const fresh=(stamp:string)=>{const age=now-Date.parse(stamp);return age>=0&&age<=120000;};
 const evidence:ResearchEvidence[]=[];
 const emit=(rule:string,direction:ResearchEvidence["direction"],patternId?:string)=>{
  if(!RESEARCH_RULES.includes(rule)||evidence.some(e=>e.rule===rule&&e.direction===direction))return;
  evidence.push({rule,direction,gates:direction!=="neutral"&&f&&fresh(f.closedAt)?assessGateEvidence(f,direction,context.patterns.filter(p=>p.id!==patternId)):[]});
 };
 if(f&&fresh(f.closedAt))for(const direction of ["bullish","bearish"] as const)for(const rule of f[direction])emit(rule,direction);
 for(const p of context.patterns)if(fresh(p.closedAt))emit(p.id+":"+p.minutes,p.direction,p.id);
 return evidence.length?{symbol,asOf:new Date(now).toISOString(),evidence}:null;
}
export function validResearchSummary(v:unknown):v is ResearchSummary[]{
 return Array.isArray(v)&&v.length<=63&&v.every(r=>r&&typeof r==="object"&&RESEARCH_RULES.includes(r.rule)&&["bullish","bearish","neutral"].includes(r.direction)&&
  ["observed","measured","matched","afterCostMatched","pending","missing"].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)&&r.observed===r.measured+r.pending+r.missing&&r.matched<=r.measured&&r.afterCostMatched<=r.matched);
}
export function validResearchEvidence(e:ResearchEvidence){
 return RESEARCH_RULES.includes(e.rule)&&["bullish","bearish","neutral"].includes(e.direction)&&((e.direction==="neutral")===e.rule.startsWith("doji:"))&&e.gates.every(g=>GATES.includes(g))&&e.gates.length<=GATES.length;
}
