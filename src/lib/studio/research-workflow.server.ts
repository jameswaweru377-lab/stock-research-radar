import {dailyReportConfig,cronAuthorized} from "./daily-report-server";
import {defaultWorkflow,parseWorkflowPolicy,parseWorkflowCommand,workflowCommand,workflowOrigin,type WorkflowJob,type WorkflowPolicy,type WorkflowCommand} from "./research-workflow";
import {runWorkflowJob} from "./research-workflow-jobs.server";
type Config=NonNullable<ReturnType<typeof dailyReportConfig>>;
type Claim="claimed"|"already-run"|"unavailable"|"unauthorized";
type Deps={config:()=>Config|null;claim:(job:WorkflowJob,cfg:Config,token:string)=>Promise<Claim>;check:(cfg:Config,token:string)=>Promise<boolean>;run:(command:WorkflowCommand)=>Promise<Response>;readPolicy:()=>Promise<WorkflowPolicy|null>;runMomentum?:()=>Promise<Response>};
const json=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
function credential(request:Request){const raw=request.headers.get("authorization")??"";return /^Bearer [a-f0-9]{64}$/.test(raw)?raw.slice(7):null;}
async function rpc(cfg:Config,token:string,name:"radar_studio_workflow_claim"|"radar_studio_workflow_status",body:object={}):Promise<unknown>{
 try{
  const r=await fetch(cfg.url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:cfg.publishableKey,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({...body,p_token:token}),cache:"no-store",redirect: "manual",signal:AbortSignal.timeout(6000)});
  if(r.status===401||r.status===403)return "unauthorized";
  if(!r.ok)return "unavailable";
  const value=await r.text();if(value.length>100)return "unavailable";
  return JSON.parse(value);
 }catch{return "unavailable";}
}
async function claim(job:WorkflowJob,cfg:Config,token:string):Promise<Claim>{
 const r=await rpc(cfg,token,"radar_studio_workflow_claim",{p_job:job});
 return r==="claimed"||r==="already-run"||r==="unauthorized"?r:"unavailable";
}
async function readPolicy():Promise<WorkflowPolicy|null>{
 try{
  const r=await fetch(workflowOrigin+"/workflowz",{cache:"no-store",redirect: "manual",signal:AbortSignal.timeout(3000)});
  if(!r.ok)return null;
  const body=await r.text();if(body.length>4096)return null;
  const data=JSON.parse(body) as {version?:unknown;configured?:unknown;policy?:unknown};
  return data.version===1&&data.configured===true?parseWorkflowPolicy(data.policy):null;
 }catch{return null;}
}
const defaults:Deps={config:dailyReportConfig,claim,check:async(cfg,token)=>await rpc(cfg,token,"radar_studio_workflow_status")==="ready",run:runWorkflowJob,readPolicy,runMomentum:async()=>{const {runMarketMomentumScan}=await import("../market/momentum-ingestion.server");const r=await runMarketMomentumScan();if("slot" in r&&(r.status==="completed"||r.status==="partial")){try{const {runDueMomentumOutcomes}=await import("../market/momentum-outcomes.server");const {runDueResearchOutcomes}=await import("../market/momentum-research.server");await Promise.allSettled([runDueMomentumOutcomes(),runDueResearchOutcomes()]);}catch{/* Outcome measurement is independent of the discovery result. */}}return json(r,r.status==="unavailable"?503:200);}};
async function boundedBody(request:Request):Promise<unknown>{
 if(!request.headers.get("content-type")?.startsWith("application/json")||!request.body||Number(request.headers.get("content-length"))>1024)return null;
 const reader=request.body.getReader(),decoder=new TextDecoder();let bytes=0,text="";
 try{for(;;){const r=await reader.read();if(r.done)break;bytes+=r.value.byteLength;if(bytes>1024){await reader.cancel();return null;}text+=decoder.decode(r.value,{stream:true});}return JSON.parse(text+decoder.decode());}
 catch{return null;}finally{reader.releaseLock();}
}
async function execute(command:WorkflowCommand,cfg:Config,token:string,deps:Deps){
 if(command.job==="issuer"&&command.issuerSlot){
  // The processing job itself atomically claims the half-hour slot and capacity.
  if(!await deps.check(cfg,token))return json({status:"unauthorized"},401);
  try{return await deps.run(command);}catch{return json({status:"unavailable"},503);}
 }
 const status=await deps.claim(command.job,cfg,token);
 if(status!=="claimed")return json({status},status==="already-run"?200:status==="unauthorized"?401:503);
 // A durable claim is consumed before work starts. No automatic retry after a failure,
 // especially for AI usage. Existing provider limits and per-job ledgers still apply.
 try{return await deps.run(command);}catch{return json({status:"unavailable"},503);}
}
export async function handleWorkflowRequest(request:Request,deps:Deps=defaults){
 const token=credential(request);
 if(!token)return json({status:"unauthorized"},401);
 const cfg=deps.config();
 if(!cfg||cfg.token===process.env.CRON_SECRET)return json({status:"unavailable"},503);
 if(request.method==="GET")return (await deps.check(cfg,token))?json({status:"ready",version:1,issuerSlots:true,momentumSlots:true}):json({status:"unavailable"},503);
 if(request.method!=="POST")return json({status:"method-not-allowed"},405);
 const body=await boundedBody(request);
 if(body&&typeof body==="object"&&"version" in body&&body.version===1&&"job" in body&&body.job==="momentum"&&Object.keys(body).length===2){
  if(!await deps.check(cfg,token))return json({status:"unauthorized"},401);
  try{return deps.runMomentum?await deps.runMomentum():json({status:"unavailable"},503);}catch{return json({status:"unavailable"},503);}
 }
 const command=parseWorkflowCommand(body);
 if(!command)return json({status:"invalid-command"},400);
 return execute(command,cfg,token,deps);
}
export async function runNativeWorkflow(job:WorkflowJob,deps:Deps=defaults){
 const cfg=deps.config();
 // When report storage isn't configured, the coordinator cannot dispatch. Preserve
 // original native behavior. Otherwise both hosts must share the durable claim.
 if(!cfg)return deps.run(workflowCommand(defaultWorkflow(),job));
 const policy=await deps.readPolicy()??defaultWorkflow();
 if(!policy.jobs[job].enabled)return json({status:"skipped"});
 return execute(workflowCommand(policy,job),cfg,cfg.token,deps);
}
export function handleNativeCron(request:Request,job:WorkflowJob){
 if(!cronAuthorized(request.headers.get("authorization")))return Promise.resolve(json({status:"unauthorized"},401));
 return runNativeWorkflow(job);
}
