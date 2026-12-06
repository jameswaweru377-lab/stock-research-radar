import {riskEvidence,type RiskFlags} from "../market/confirmed-risk";
export type HistoricalHorizon={minutes:15|30|60;higherPercent:number|null;meanMovePercent:number|null;typicalWorstDropPercent:number|null;sampleSize:number|null;meanDifferencePoints:number|null;adverseDifferencePoints:number|null};
// Only the frozen published aggregate is available in the repo, not absolute
// conditional distributions or denominators. Do not back-solve or guess them.
export const historicalRisk=Object.fromEntries((["B","C","F"] as const).map(flag=>[flag,{
 label:riskEvidence[flag].label,summary:riskEvidence[flag].effect,
 horizons:([15,30,60] as const).map((minutes,i):HistoricalHorizon=>({minutes,higherPercent:null,meanMovePercent:null,typicalWorstDropPercent:null,sampleSize:null,meanDifferencePoints:flag==="B"?[-.015,-.028,-.050][i]:null,adverseDifferencePoints:flag==="C"?[.28,.34,.37][i]:flag==="F"?[.66,.85,1.04][i]:null}))
}])) as Record<keyof RiskFlags,{label:string;summary:string;horizons:HistoricalHorizon[]}>;
