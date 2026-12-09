import {riskEvidence,type RiskFlags} from "../market/confirmed-risk";
export type HistoricalHorizon={minutes:15|30|60;higherPercent:number|null;meanMovePercent:number|null;typicalWorstDropPercent:number|null;sampleSize:number|null;meanDifferencePoints:number|null;adverseDifferencePoints:number|null};
// Corrected 2022–2023 practice-year results (scripts/research-risk-variant-sweep.mjs, grid ddb9a5b3,
// 189 stocks, 501 days; pooled ON-minus-OFF, day-block bootstrap, Bonferroni over 192 tests).
// meanMove = average forward return while the flag is on; worst drop = average worst dip (MAE);
// differences are vs minutes when the flag is off. "% higher" and 60 minutes were not measured.
const measured:Record<"C"|"F",Partial<Record<15|30,Omit<HistoricalHorizon,"minutes"|"higherPercent">>>>={
 C:{15:{meanMovePercent:0.0045,typicalWorstDropPercent:0.6167,sampleSize:1381559,meanDifferencePoints:0.0042,adverseDifferencePoints:0.3520},
    30:{meanMovePercent:-0.0150,typicalWorstDropPercent:0.8006,sampleSize:1382560,meanDifferencePoints:-0.0171,adverseDifferencePoints:0.4288}},
 F:{15:{meanMovePercent:-0.0140,typicalWorstDropPercent:1.0254,sampleSize:69112,meanDifferencePoints:-0.0153,adverseDifferencePoints:0.7729},
    30:{meanMovePercent:-0.0120,typicalWorstDropPercent:1.3933,sampleSize:68284,meanDifferencePoints:-0.0145,adverseDifferencePoints:1.0372}},
};
export const historicalRisk=Object.fromEntries((["C","F"] as const).map(flag=>[flag,{
 label:riskEvidence[flag].label,summary:riskEvidence[flag].effect,
 horizons:([15,30,60] as const).map((minutes):HistoricalHorizon=>{
  const m=minutes===60?undefined:measured[flag][minutes];
  return {minutes,higherPercent:null,meanMovePercent:m?.meanMovePercent??null,typicalWorstDropPercent:m?.typicalWorstDropPercent??null,sampleSize:m?.sampleSize??null,meanDifferencePoints:m?.meanDifferencePoints??null,adverseDifferencePoints:m?.adverseDifferencePoints??null};
 })
}])) as Record<keyof RiskFlags,{label:string;summary:string;horizons:HistoricalHorizon[]}>;
