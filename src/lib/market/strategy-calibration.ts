/** Chronological research calibration. No new action rules, executions or probability claims. */
import type {PaperFeatures} from "./momentum-paper-engine";
import type {PatternEvidence} from "./classical-patterns";
export const CALIBRATION_VERSION="closed-candle-calibration-v1";
export const GATES=["trend","volume","trend-volume","pattern-agreement","multi-family","not-extended"] as const;
export type Gate=typeof GATES[number];
export type Direction="bullish"|"bearish";
export type CalibrationEvent={rule:string;direction:Direction;date:string;symbol:string;closedAt:string;marks:(number|null)[];gates:Gate[]};
export const COST=.002; // Illustrative 20 bps total friction. No claim of achievable fills.
const HORIZONS=[5,15,60] as const;
export function assessGateEvidence(f:PaperFeatures,direction:Direction,patterns:PatternEvidence[]):Gate[]{
 const values=[f.lastClose,f.atr,f.ema9,f.ema20,f.vwap,f.volumeRatio];
 if(values.some(v=>!Number.isFinite(v)||v<=0)||!Number.isFinite(Date.parse(f.closedAt)))return [];
 const sign=direction==="bullish"?1:-1,at=Date.parse(f.closedAt),gates:Gate[]=[];
 const trend=sign*(f.ema9-f.ema20)>0&&sign*(f.lastClose-f.vwap)>0;
 const volume=f.volumeRatio>=1.5;
 if(trend)gates.push("trend");if(volume)gates.push("volume");if(trend&&volume)gates.push("trend-volume");
 if(patterns.some(p=>p.direction===direction&&[1,5].includes(p.minutes)&&Number.isFinite(Date.parse(p.closedAt))&&at-Date.parse(p.closedAt)>=0&&at-Date.parse(p.closedAt)<p.minutes*60000))gates.push("pattern-agreement");
 const families=new Set(f[direction].map(x=>x==="ema-pullback"||x==="macd-cross"?"trend":"structure"));
 if(families.size>=2)gates.push("multi-family");
 if(sign*(f.lastClose-f.vwap)<Math.max(.03*f.vwap,2.5*f.atr))gates.push("not-extended");
 return gates;
}
export function measureCalibration(events:CalibrationEvent[],minutes:5|15|60){
 const i=HORIZONS.indexOf(minutes);let matched=0,flat=0,missing=0,afterCostMatched=0,sum=0;
 const days=new Set<string>();
 for(const e of events){
  const mark=e.marks[i];
  if(typeof mark!=="number"||!Number.isFinite(mark)){missing++;continue;}
  const signed=mark*(e.direction==="bullish"?1:-1);
  days.add(e.date);sum+=signed;
  if(signed>0)matched++;else if(signed===0)flat++;
  if(signed>COST)afterCostMatched++;
 }
 const measured=events.length-missing,rate=measured?matched/measured:null,z=1.96;
 const lower=rate===null?null:(rate+z*z/(2*measured)-z*Math.sqrt((rate*(1-rate)+z*z/(4*measured))/measured))/(1+z*z/measured);
 return {observed:events.length,measured,matched,flat,missing,days:days.size,rate,nominalWilsonLower:lower,afterCostMatched,afterCostRate:measured?afterCostMatched/measured:null,meanAfterCost:measured?sum/measured-COST:null};
}
type Stats=ReturnType<typeof measureCalibration>;
export function measurePair(events:CalibrationEvent[],candidate:Gate|null,minutes:5|15|60=15){
 return {baseline:measureCalibration(events,minutes),candidate:candidate?measureCalibration(events.filter(e=>e.gates.includes(candidate)),minutes):null};
}
function qualifies(baseline:Stats,candidate:Stats|null,min:number,uplift:number,final=false):boolean{
 return Boolean(candidate&&candidate.measured>=min&&candidate.days>=5&&candidate.observed>=.2*baseline.observed&&
  candidate.measured>=.8*candidate.observed&&baseline.rate!==null&&candidate.rate!==null&&candidate.rate-baseline.rate>=uplift&&
  candidate.meanAfterCost!==null&&candidate.meanAfterCost>0&&(!final||(candidate.rate>=.60&&(candidate.nominalWilsonLower??0)>.5)));
}
/** Rank only the training period; fixed candidate thereafter. */
export function selectCandidate(train:CalibrationEvent[]):Gate|null{
 const base=measureCalibration(train,15);
 return GATES.map(g=>({g,stats:measureCalibration(train.filter(e=>e.gates.includes(g)),15)}))
  .filter(x=>qualifies(base,x.stats,40,.03))
  .sort((a,b)=>(b.stats.afterCostRate??0)-(a.stats.afterCostRate??0)||b.stats.measured-a.stats.measured||GATES.indexOf(a.g)-GATES.indexOf(b.g))[0]?.g??null;
}
export function calibrateRule(train:CalibrationEvent[],validation:CalibrationEvent[],holdout:CalibrationEvent[]){
 const candidate=selectCandidate(train);
 const t=measurePair(train,candidate),v=measurePair(validation,candidate),h=measurePair(holdout,candidate);
 const enough=t.baseline.measured>=40&&t.baseline.days>=5;
 const status=!enough?"insufficient-data":candidate===null?"no-candidate":!qualifies(v.baseline,v.candidate,25,.03)?"validation-failed":
  !qualifies(h.baseline,h.candidate,25,.05,true)?"holdout-failed":"research-supported";
 return {candidate,status,train:t,validation:v,holdout:h,secondary:[5,60].map(m=>({minutes:m,...measurePair(holdout,candidate,m as 5|60)}))};
}
