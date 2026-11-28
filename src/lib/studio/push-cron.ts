import {priorNySessionCandidate} from "./daily-report";
import type {StoreRead} from "./daily-report-server";
import type {PushDelivery} from "./web-push-server";
type PushCronResult=PushDelivery|{status:"skipped";reason:string};
export async function runPushCron(deps:{enabled:boolean;clock?:()=>Date;read:()=>Promise<StoreRead>;send:(session:string)=>Promise<PushDelivery>}):Promise<PushCronResult>{
 if(!deps.enabled)return {status:"disabled",attempted:0,accepted:0,expired:0};
 const candidate=priorNySessionCandidate((deps.clock??(()=>new Date()))());
 if(!candidate)return {status:"skipped",reason:"No prior NY weekday candidate."};
 try{
  const report=await deps.read();
  if(report.status==="unavailable")return {status:"unavailable",attempted:0,accepted:0,expired:0};
  if(report.status!=="stored"||report.report.session!==candidate)return {status:"skipped",reason:"No verified archived report for the candidate session."};
  return await deps.send(candidate);
 }catch{return {status:"unavailable",attempted:0,accepted:0,expired:0}}
}
