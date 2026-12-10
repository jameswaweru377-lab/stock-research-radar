import {riskEvidence,type RiskFlags} from "../market/confirmed-risk";
export type HistoricalHorizon={minutes:15|30|60;higherPercent:number|null;meanMovePercent:number|null;typicalWorstDropPercent:number|null;sampleSize:number|null;meanDifferencePoints:number|null;adverseDifferencePoints:number|null};
// Sealed 2024–2025 confirmation (scripts/research-risk-sealed-confirmation.mjs on branch
// research/sealed-2024-2025, grid d634ae03, 189 stocks, 502 days; pooled ON-minus-OFF, day-block bootstrap).
// Rules: C = first 5 minutes, F = close more than 2% below the close 10 minutes earlier.
// meanMove = average forward return while the flag is on; worst drop = average worst dip (MAE);
// differences are vs minutes when the flag is off. "% higher" and 60 minutes were not measured.
const measured:Record<"C"|"F",Partial<Record<15|30,Omit<HistoricalHorizon,"minutes"|"higherPercent">>>>={
 C:{15:{meanMovePercent:0.0057,typicalWorstDropPercent:0.5726,sampleSize:457211,meanDifferencePoints:0.0056,adverseDifferencePoints:0.3474},
    30:{meanMovePercent:0.0085,typicalWorstDropPercent:0.7160,sampleSize:458294,meanDifferencePoints:0.0084,adverseDifferencePoints:0.4006}},
 F:{15:{meanMovePercent:0.0323,typicalWorstDropPercent:1.2592,sampleSize:29113,meanDifferencePoints:0.0324,adverseDifferencePoints:1.0385},
    30:{meanMovePercent:0.1754,typicalWorstDropPercent:1.6196,sampleSize:28664,meanDifferencePoints:0.1757,adverseDifferencePoints:1.3101}},
};
export const historicalRisk=Object.fromEntries((["C","F"] as const).map(flag=>[flag,{
 label:riskEvidence[flag].label,summary:riskEvidence[flag].effect,
 horizons:([15,30,60] as const).map((minutes):HistoricalHorizon=>{
  const m=minutes===60?undefined:measured[flag][minutes];
  return {minutes,higherPercent:null,meanMovePercent:m?.meanMovePercent??null,typicalWorstDropPercent:m?.typicalWorstDropPercent??null,sampleSize:m?.sampleSize??null,meanDifferencePoints:m?.meanDifferencePoints??null,adverseDifferencePoints:m?.adverseDifferencePoints??null};
 })
}])) as Record<keyof RiskFlags,{label:string;summary:string;horizons:HistoricalHorizon[]}>;
