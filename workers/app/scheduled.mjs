import {defaultWorkflow,parseWorkflowPolicy,dueWorkflowJobs,workflowCommand,processingOrigin,processingPath,workflowOrigin} from "../../src/lib/studio/research-workflow.ts";
import {recordBeat} from "../../src/lib/job-heartbeat.ts";
import {marketSessionOpen} from "../../src/lib/studio/market-session.ts";
import {momentumScanSlot} from "../../src/lib/market/momentum-scan-slot.ts";

// Restore the existing documented coordinator, using the scoped report token.
// Disabled/invalid configuration must never start provider or AI work.
export async function runScheduled(controller,env,fetcher=fetch,log=console.info,retryMs=5000){
 if(controller.cron!=="*/15 * * * *"||env.RADAR_WORKFLOW_ENABLED!=="true"){
  log("Radar scheduled: disabled or unexpected trigger");return {status:"skipped"};
 }
 const token=env.RADAR_STUDIO_REPORT_TOKEN;
 if(!/^[a-f0-9]{64}$/.test(token??""))throw Error("Scheduled report token missing or invalid");
 let policy=defaultWorkflow();
 if(env.RADAR_WORKFLOW_POLICY){try{policy=parseWorkflowPolicy(JSON.parse(env.RADAR_WORKFLOW_POLICY));}catch{policy=null;}}
 if(!policy)throw Error("Invalid scheduled workflow policy");
 const when=new Date(controller.scheduledTime);
 const jobs=dueWorkflowJobs(policy,when).map(job=>workflowCommand(policy,job));
 if(momentumScanSlot(when))jobs.push({version:1,job:"momentum"});
 if(!jobs.length)return {status:"skipped"};
 // Keep heavy computation on the existing processing backend with durable claim safeguards.
 const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
 // The site runs on Cloudflare: call this same Worker. The old Vercel address is only a fallback when there is no self binding.
 const self=env.WORKER_SELF_REFERENCE;
 const url=(self?workflowOrigin:processingOrigin)+processingPath;
 if(self)fetcher=(u,i)=>self.fetch(u,i);
 const ready=()=>fetcher(url,{headers,redirect:"manual",signal:AbortSignal.timeout(10000)});
 let readiness=await ready();
 // The storage check can time out on a cold start; one retry keeps a once-a-day job from being lost.
 if(readiness.status===503){await new Promise(resolve=>setTimeout(resolve,retryMs));readiness=await ready();}
 if(!readiness.ok)throw Error("Scheduled backend readiness HTTP "+readiness.status);
 const capabilities=await readiness.json();
 if(capabilities.status!=="ready"||capabilities.version!==1)throw Error("Scheduled backend not ready");
 const failed=[];
 for(const command of jobs){
  if((command.job==="issuer"&&!capabilities.issuerSlots)||(command.job==="momentum"&&!capabilities.momentumSlots)){failed.push(command.job);continue;}
  try{
   const response=await fetcher(url,{method:"POST",headers,body:JSON.stringify(command),redirect:"manual",signal:AbortSignal.timeout(240000)});
   if(!response.ok)failed.push(command.job);
   log("Radar scheduled",command.job,response.status);
  }catch{failed.push(command.job);}
 }
 if(failed.length)throw Error("Scheduled jobs failed: "+failed.join(","));
 return {status:"completed",jobs:jobs.map(job=>job.job)};
}

// Every 10 minutes (its own trigger), rebuild the research snapshot (about a minute) and save it, so pages read a saved copy instantly.
// 10, not 15: a copy counts as fresh for 15 minutes, so the next one must land before that.
// The same call saves the day's scores to R2 once per session.
export async function dailyScoreCapture(controller,env){
 if(controller.cron!=="*/10 * * * *"||!env.WORKER_SELF_REFERENCE||!/^[a-f0-9]{64}$/.test(env.RADAR_STUDIO_REPORT_TOKEN??""))return {status:"skipped"};
 const response=await env.WORKER_SELF_REFERENCE.fetch("https://stock-research-radar.jameswaweru377.workers.dev/api/studio?refresh=1",{headers:{Authorization:"Bearer "+env.RADAR_STUDIO_REPORT_TOKEN},signal:AbortSignal.timeout(240000)});
 // Read the whole body: ending the run before it arrives cancels the rebuild on the other side.
 const body=await response.text();
 console.info("Studio refresh",response.status,body.length);
 return {status:response.ok?"requested":"failed",http:response.status};
}

// Once a day, ask the site to add the last completed trading day to the forward paper test (it starts the test on the first run).
export async function dailyForwardTest(controller,env){
 const when=new Date(controller.scheduledTime);
 if(controller.cron!=="*/15 * * * *"||!env.WORKER_SELF_REFERENCE||!/^[a-f0-9]{64}$/.test(env.RADAR_STUDIO_REPORT_TOKEN??"")||![7,13].includes(when.getUTCHours())||when.getUTCMinutes()!==0)return {status:"skipped"};
 const response=await env.WORKER_SELF_REFERENCE.fetch("https://stock-research-radar.jameswaweru377.workers.dev/api/market/forward-test",{method:"POST",headers:{Authorization:"Bearer "+env.RADAR_STUDIO_REPORT_TOKEN},signal:AbortSignal.timeout(120000)});
 return {status:response.ok?"requested":"failed",http:response.status};
}

// The day's two biggest movers are picked 15 minutes before the New York close (DST and early closes included); stocks already picked are started and updated at 07:00 and 13:00 UTC.
export async function dailyForwardMovers(controller,env){
 const when=new Date(controller.scheduledTime),lastSlot=marketSessionOpen(when)&&!marketSessionOpen(new Date(when.valueOf()+15*60_000)),slot=when.getUTCMinutes()===0&&[7,13].includes(when.getUTCHours())?"update":lastSlot?"?pick=1":null;
 if(controller.cron!=="*/15 * * * *"||!env.WORKER_SELF_REFERENCE||!/^[a-f0-9]{64}$/.test(env.RADAR_STUDIO_REPORT_TOKEN??"")||slot===null)return {status:"skipped"};
 const response=await env.WORKER_SELF_REFERENCE.fetch("https://stock-research-radar.jameswaweru377.workers.dev/api/market/forward-movers"+(slot==="update"?"":slot),{method:"POST",headers:{Authorization:"Bearer "+env.RADAR_STUDIO_REPORT_TOKEN},signal:AbortSignal.timeout(120000)});
 return {status:response.ok?"requested":"failed",http:response.status};
}

// Writes a heartbeat after a job really ran (skipped ticks write nothing) so the Tools page can show Online.
export async function withBeat(env,job,run){
 let result;
 try{result=await run();}catch(error){await recordBeat(env.RESEARCH_ARCHIVE,job,false);throw error;}
 if(result&&result.status!=="skipped")await recordBeat(env.RESEARCH_ARCHIVE,job,result.status!=="failed");
 return result;
}
