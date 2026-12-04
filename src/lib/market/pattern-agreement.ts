import {PATTERN_NAMES,type PatternContext,type PatternEvidence,type PatternId} from "./classical-patterns";
const M=60_000;
const structures=new Set<PatternId>(["double-top","double-bottom","bull-flag","bear-flag","head-and-shoulders","inverse-head-and-shoulders","ascending-triangle","descending-triangle","rising-wedge","falling-wedge"]);
export type PatternDirection="bullish"|"bearish";
export type PatternAgreement={direction:PatternDirection|"conflict"|"neutral"|"unavailable";patternCount:number;freshDirections:PatternDirection[];crossFamily:boolean;crossTimeframe:boolean};
/** Pattern agreement is research evidence only, not a live action or calibrated probability. */
export function classifyPatternAgreement(context:PatternContext|null|undefined,now:number):PatternAgreement{
 const empty:PatternAgreement={direction:"unavailable",patternCount:0,freshDirections:[],crossFamily:false,crossTimeframe:false};
 const at=Date.parse(context?.closedAt??"");
 if(!context||!Array.isArray(context.patterns)||!Number.isFinite(now)||!Number.isFinite(at)||at>now||now-at>2*M)return empty;
 const unique=new Map<string,PatternEvidence>();
 for(const p of context.patterns){
  if(!p||!Object.hasOwn(PATTERN_NAMES,p.id)||![1,5].includes(p.minutes)||!["bullish","bearish","neutral"].includes(p.direction))continue;
  const t=Date.parse(p.closedAt);
  if(!Number.isFinite(t)||t>at||at-t>=p.minutes*M||p.direction==="neutral")continue;
  unique.set(p.id+":"+p.minutes+":"+p.direction,p);
 }
 const active=[...unique.values()];
 const directions=[...new Set(active.map(p=>p.direction as PatternDirection))];
 const freshDirections=[...new Set(active.filter(p=>Date.parse(p.closedAt)===at).map(p=>p.direction as PatternDirection))];
 const direction=directions.length===0?"neutral":directions.length===1?directions[0]:"conflict";
 return {direction,patternCount:active.length,freshDirections,
  crossFamily:directions.length===1&&new Set(active.map(p=>structures.has(p.id)?"structure":"candlestick")).size>1,
  crossTimeframe:directions.length===1&&new Set(active.map(p=>p.minutes)).size>1};
}
