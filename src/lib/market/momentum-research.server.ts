/** Private bounded prospective observation storage, no orders. */
import {unstable_cache} from "next/cache";
import {dailyReportConfig} from "../studio/daily-report-server";
import {momentumStoreRpc} from "./momentum-store.server";
import {runDueMomentumOutcomes,type DueOutcome} from "./momentum-outcomes.server";
import {validResearchEvidence,validResearchSummary,type ResearchSnapshot,type ResearchSummary} from "./momentum-research";
type Rpc="radar_momentum_research_record"|"radar_momentum_research_due"|"radar_momentum_research_marks"|"radar_momentum_research_summary";
async function rpc(name:Rpc,params:Record<string,unknown>={}){
 const config=dailyReportConfig();if(!config)throw Error("Research storage unavailable");
 return momentumStoreRpc(name,params,config,fetch);
}
export async function recordResearchSnapshots(rows:ResearchSnapshot[]){
 if(!rows.length||rows.length>6||rows.some(r=>!r.evidence.length||r.evidence.length>32||!r.evidence.every(validResearchEvidence)))return 0;
 const stored=await rpc("radar_momentum_research_record",{p_rows:rows});
 return typeof stored==="number"&&Number.isInteger(stored)&&stored>=0&&stored<=rows.length?stored:0;
}
export async function runDueResearchOutcomes(){
 return runDueMomentumOutcomes({maxGroups:2,due:async()=>await rpc("radar_momentum_research_due") as DueOutcome[],save:async rows=>{
  const stored=await rpc("radar_momentum_research_marks",{p_rows:rows});return typeof stored==="number"?stored:0;
 }});
}
const cachedSummary=unstable_cache(async()=>{
 const rows=await rpc("radar_momentum_research_summary");
 if(!validResearchSummary(rows))throw Error("Invalid research summary");
 return rows;
},["momentum-research-summary-v1"],{revalidate:120});
export async function readResearchSummary():Promise<{status:"ready"|"unavailable";rows:ResearchSummary[]}>{
 try{return {status:"ready",rows:await cachedSummary()};}catch{return {status:"unavailable",rows:[]};}
}
