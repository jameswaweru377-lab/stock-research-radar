import type {LongReturnPeriod,PerformanceEvidence} from "../lib/studio/types";
const periods:LongReturnPeriod[]=["2y","3y","5y"];
export function MultiYearReturns({evidence}:{evidence:PerformanceEvidence|null|undefined}){
 return <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums" aria-label="Multi-year price returns">
  {periods.map(period=>{
    const observation=evidence?.longReturns?.[period];
    const value=observation&&Number.isFinite(observation.percent)?observation.percent:null;
    return <span key={period} title={observation?evidence?.source+" · "+observation.from+" to "+observation.to+" · Split-adjusted price return, excludes dividends"+(evidence?.status==="stale"?" · Stale":""):"Comparable "+period.toUpperCase()+" price history unavailable"}><span className="muted">{period.toUpperCase()} </span><strong className={value===null||evidence?.status==="stale"?"muted":value>0?"text-[var(--positive)]":value<0?"text-[var(--negative)]":""}>{value===null?"N/A":(value>0?"+":"")+value.toFixed(1)+"%"}</strong></span>;
  })}
 </div>;
}
