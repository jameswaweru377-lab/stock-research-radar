import type {MomentumStage} from "./momentum-engine";
export const BENCHMARK_STAGES=["unusual-activity","early-momentum","confirmed-breakout","overextended","momentum-reversal"] as const;
export type StagePair={iex:MomentumStage|null;sip:MomentumStage|null};
const ratio=(n:number,d:number)=>d>0?n/d:null;
/** Agreement with the same formula applied to independent consolidated inputs, not ground truth or predictive accuracy. */
export function summarizeStageAgreement(rows:StagePair[]){
 const stages=BENCHMARK_STAGES.map(stage=>{
  let truePositive=0,falsePositive=0,falseNegative=0,missingIex=0,unverifiedIex=0;
  for(const row of rows){
   if(row.sip===null){if(row.iex===stage)unverifiedIex++;continue;}
   if(row.sip===stage){if(row.iex===null)missingIex++;else if(row.iex===stage)truePositive++;else falseNegative++;}
   else if(row.iex===stage)falsePositive++;
  }
  return {stage,truePositive,falsePositive,falseNegative,missingIex,unverifiedIex,precision:ratio(truePositive,truePositive+falsePositive),recallIncludingMissing:ratio(truePositive,truePositive+falseNegative+missingIex),
    pairedRecall:ratio(truePositive,truePositive+falseNegative)};
 });
 return {total:rows.length,paired:rows.filter(r=>r.iex!==null&&r.sip!==null).length,referenceAvailable:rows.filter(r=>r.sip!==null).length,iexAvailable:rows.filter(r=>r.iex!==null).length,stages};
}
