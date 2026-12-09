/** Restricted server-side RPC bridge; stores no private portfolio or user data. */
import {dailyReportConfig,type StoreWrite} from "./daily-report-server";
import {validateDailyReport,type DailyReport} from "./daily-report";
import {evaluateScoreArchives,validateScoreArchive,SCORE_ARCHIVE_RETAINED_SESSIONS,DURABLE_SCORE_ARCHIVE_RETAINED_SESSIONS,type ScoreRubric,type ScoreArchive,type ScoreValidationResult} from "./score-validation";
import type {StudioSnapshot,PerformanceEvidence} from "./types";
type Config=NonNullable<ReturnType<typeof dailyReportConfig>>;
type ArchiveRead={status:"stored"|"empty"|"unavailable";records:ScoreArchive[]};

const maxBytes=4_000_000;
async function rpc(name:"radar_studio_score_read"|"radar_studio_score_record"|"radar_studio_durable_score_read"|"radar_studio_durable_score_record",params:Record<string,unknown>,config:Config,fetcher:typeof fetch):Promise<unknown>{
 const response=await fetcher(config.url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({...params,p_token:config.token}),cache:"no-store",redirect: "manual",signal:AbortSignal.timeout(6000)});
 if(!response.ok||!response.body||Number(response.headers.get("content-length"))>maxBytes)throw Error("Score store unavailable");
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let bytes=0,value="";
 try{for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>maxBytes){await reader.cancel();throw Error("Oversized score store response")}value+=decoder.decode(next.value,{stream:true})}return JSON.parse(value+decoder.decode())}
 finally{reader.releaseLock()}
}
export async function readScoreArchives(config=dailyReportConfig(),fetcher:typeof fetch=fetch,rubric:ScoreRubric="five-factor-v1"):Promise<ArchiveRead>{
 if(!config)return {status:"unavailable",records:[]};
 try{
  const rows=await rpc(rubric==="durable-v2.2"?"radar_studio_durable_score_read":"radar_studio_score_read",{},config,fetcher);
  if(!Array.isArray(rows)||rows.length>(rubric==="durable-v2.2"?DURABLE_SCORE_ARCHIVE_RETAINED_SESSIONS:SCORE_ARCHIVE_RETAINED_SESSIONS))throw Error("Invalid archive");
  const records:ScoreArchive[]=[];
  for(const item of rows){const row=validateScoreArchive(item,rubric);if(!row||records.some(r=>r.session===row.session))throw Error("Invalid observation");records.push(row)}
  return {status:records.length?"stored":"empty",records};
 }catch{return {status:"unavailable",records:[]}}
}
export async function writeScoreDay(report:DailyReport,observation:ScoreArchive|null,config=dailyReportConfig(),fetcher:typeof fetch=fetch):Promise<StoreWrite>{
 if(!config||!validateDailyReport(report)||!report.session)return "unavailable";
 if(observation&&(!validateScoreArchive(observation,observation.rubric)||observation.session!==report.session||observation.generatedAt!==report.generatedAt))return "unavailable";
 try{const result=await rpc(observation?.rubric==="durable-v2.2"?"radar_studio_durable_score_record":"radar_studio_score_record",{p_report:report,p_observation:observation},config,fetcher);return result==="inserted"||result==="exists"?result:"unavailable"}
 catch{return "unavailable"}
}
export async function scoreValidationResponse(read:()=>Promise<ArchiveRead>,getSnapshot:()=>Promise<StudioSnapshot>,clock=()=>new Date(),rubric:ScoreRubric="five-factor-v1",getAdditionalPrices?:(records:ScoreArchive[],snapshot:StudioSnapshot)=>Promise<Record<string,PerformanceEvidence>>):Promise<{archiveStatus:"stored"|"empty"|"unavailable";result:ScoreValidationResult|null}>{
 try{const {status,records}=await read();if(status!=="stored"||!records.length)return {archiveStatus:status==="stored"?"unavailable":status,result:null};
  // Reject impossible capture dates before making provider calls. A source outage must not erase
  // retained evidence counts, and only genuinely scored observations require later prices.
  const captured=evaluateScoreArchives(records,null,clock(),rubric);
  if(!captured.archiveCount)return {archiveStatus:"unavailable",result:null};
  if(captured.scoredObservations>0){
    try{const snapshot=await getSnapshot(); const additional=await getAdditionalPrices?.(records,snapshot).catch(()=>({}))??{}; return {archiveStatus:"stored",result:evaluateScoreArchives(records,snapshot,clock(),rubric,additional)}}
    catch{/* Preserve valid archived counts and keep outcomes unavailable. */}
  }
  return {archiveStatus:"stored",result:captured}
 }catch{return {archiveStatus:"unavailable",result:null}}
}
