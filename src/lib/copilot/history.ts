import {riskEvidence,type RiskFlags} from "../market/confirmed-risk";
export type HistoricalHorizon={minutes:15|30|60;higherPercent:number|null;meanMovePercent:number|null;typicalWorstDropPercent:number|null;sampleSize:number|null;meanDifferencePoints:number|null;adverseDifferencePoints:number|null};
// Corrected 2022–2023 practice-year results. No inferred odds or denominators.
export const historicalRisk=Object.fromEntries((["C","F"] as const).map(flag=>[flag,{
 label:riskEvidence[flag].label,summary:riskEvidence[flag].effect,
 horizons:([15,30,60] as const).map((minutes):HistoricalHorizon=>({minutes,higherPercent:null,meanMovePercent:null,typicalWorstDropPercent:minutes===15?(flag==="C"?.62:1.03):null,sampleSize:null,meanDifferencePoints:null,adverseDifferencePoints:null}))
}])) as Record<keyof RiskFlags,{label:string;summary:string;horizons:HistoricalHorizon[]}>;
