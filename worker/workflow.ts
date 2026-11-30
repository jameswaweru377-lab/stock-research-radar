import {defaultWorkflow,parseWorkflowPolicy,dueWorkflowJobs,workflowCommand,processingOrigin,processingPath} from "../src/lib/studio/research-workflow";
export type WorkflowEnv={RADAR_WORKFLOW_ENABLED?:string;RADAR_WORKFLOW_POLICY?:string;RADAR_STUDIO_REPORT_TOKEN?:string};
import {ISSUER_SLOT_LIMIT} from "../src/lib/studio/issuer-slot";
export const schedule="*/15 * * * *";
export function workflowStatus(env:WorkflowEnv={}){
 let policy=defaultWorkflow();
 if(env.RADAR_WORKFLOW_POLICY!==undefined){
  try{const parsed=parseWorkflowPolicy(JSON.parse(env.RADAR_WORKFLOW_POLICY));if(!parsed)return {version:1,configured:false,policy:null};policy=parsed;}
  catch{return {version:1,configured:false,policy:null};}
 }
 return {version:1,configured:env.RADAR_WORKFLOW_ENABLED==="true"&&/^[a-f0-9]{64}$/.test(env.RADAR_STUDIO_REPORT_TOKEN??""),policy:{...policy,issuerBatch:Math.min(ISSUER_SLOT_LIMIT,policy.issuerBatch)},issuerSchedule:"regular US market session / 30 minutes"};
}
/** No public trigger, no redirects, no API credentials except the existing scoped report credential.
 * Each due slot checks the new engine's capability before dispatching. */
export async function dispatchScheduled(scheduledTime:number,env:WorkflowEnv={},upstream:typeof fetch=fetch){
 const status=workflowStatus(env);
 if(!status.configured||!status.policy)return;
 const jobs=dueWorkflowJobs(status.policy,new Date(scheduledTime));
 if(!jobs.length)return;
 const endpoint=processingOrigin+processingPath;
 const headers={Authorization:"Bearer "+env.RADAR_STUDIO_REPORT_TOKEN,Accept:"application/json"};
 try{
  const health=await upstream(endpoint,{method:"GET",headers,redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(8000)});
  if(!health.ok)return;
  const ready=await health.json() as {status?:string;version?:number;issuerSlots?:boolean};
  if(ready.status!=="ready"||ready.version!==1)return;
  // A configured daily job can coincide with a half-hour slot. Dispatch each
  // once, daily job first, while retaining separate durable claims.
  for(const job of [...jobs].sort((a,b)=>Number(a==="issuer")-Number(b==="issuer"))){
   if(job==="issuer"&&ready.issuerSlots!==true)continue;
   const response=await upstream(endpoint,{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(workflowCommand(status.policy,job)),redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(250000)});
   if(!response.ok)console.warn("Research workflow backend unavailable",job,response.status);
   await response.body?.cancel();
  }
 }catch{console.warn("Research workflow dispatch unavailable",jobs[0]);}
}
