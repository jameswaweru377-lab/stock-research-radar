import {issuerSlotStart,ISSUER_SLOT_LIMIT} from "./issuer-slot";
/** Versioned wire contract. No provider calls, secrets, scoring or Node-only APIs. */
export const workflowJobs=["discovery","report","issuer","push","luna"] as const;
export type WorkflowJob=typeof workflowJobs[number];
export type LunaFocus="news-first"|"evidence-only";
type JobPolicy={enabled:boolean;at:string};
export type WorkflowPolicy={version:1;jobs:Record<WorkflowJob,JobPolicy>;issuerBatch:number;lunaTop:number;lunaFocus:LunaFocus};
export type WorkflowCommand={version:1;job:WorkflowJob;issuerBatch?:number;issuerSlot?:true;lunaTop?:number;lunaFocus?:LunaFocus};
export const workflowOrigin="https://stock-research-radar.jameswaweru377.workers.dev";
export const processingOrigin="https://stock-research-radar.vercel.app";
export const processingPath="/api/studio/workflow";
export const fallbackHours:Record<WorkflowJob,number>={discovery:7,report:8,issuer:9,push:10,luna:14};
export function defaultWorkflow():WorkflowPolicy{
 return {version:1,jobs:{discovery:{enabled:true,at:"06:00"},report:{enabled:true,at:"07:00"},issuer:{enabled:true,at:"08:00"},push:{enabled:true,at:"09:00"},luna:{enabled:true,at:"13:00"}},issuerBatch:20,lunaTop:15,lunaFocus:"news-first"};
}
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,keys:string[])=>Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const integer=(x:unknown,min:number,max:number):x is number=>typeof x==="number"&&Number.isInteger(x)&&x>=min&&x<=max;
const focus=(x:unknown):x is LunaFocus=>x==="news-first"||x==="evidence-only";
export function parseWorkflowPolicy(x:unknown):WorkflowPolicy|null{
 if(!obj(x)||!exact(x,["version","jobs","issuerBatch","lunaTop","lunaFocus"])||x.version!==1||
  !integer(x.issuerBatch,1,100)||!integer(x.lunaTop,1,15)||!focus(x.lunaFocus)||!obj(x.jobs)||!exact(x.jobs,[...workflowJobs]))return null;
 const p=defaultWorkflow(),used=new Set<string>();
 for(const job of workflowJobs){
  const value=x.jobs[job];
  if(!obj(value)||!exact(value,["enabled","at"])||typeof value.enabled!=="boolean"||typeof value.at!=="string"||!/^\d{2}:(00|15|30|45)$/.test(value.at))return null;
  const [h,m]=value.at.split(":").map(Number);
  if(h<5||h*60+m>=fallbackHours[job]*60||(value.enabled&&used.has(value.at)))return null;
  if(value.enabled)used.add(value.at);
  p.jobs[job]={enabled:value.enabled,at:value.at};
 }
 return {...p,issuerBatch:x.issuerBatch,lunaTop:x.lunaTop,lunaFocus:x.lunaFocus};
}
export function workflowCommand(p:WorkflowPolicy,job:WorkflowJob):WorkflowCommand{
 return job==="issuer"?{version:1,job,issuerBatch:Math.min(ISSUER_SLOT_LIMIT,p.issuerBatch),issuerSlot:true}:job==="luna"?{version:1,job,lunaTop:p.lunaTop,lunaFocus:p.lunaFocus}:{version:1,job};
}
export function parseWorkflowCommand(x:unknown):WorkflowCommand|null{
 if(!obj(x)||x.version!==1||typeof x.job!=="string"||!workflowJobs.includes(x.job as WorkflowJob))return null;
 const job=x.job as WorkflowJob;
 if(job==="issuer"){
  if(exact(x,["version","job","issuerBatch","issuerSlot"])&&x.issuerSlot===true&&integer(x.issuerBatch,1,ISSUER_SLOT_LIMIT))return {version:1,job,issuerBatch:x.issuerBatch,issuerSlot:true};
  // Legacy daily command remains readable while the edge and backend roll out.
  return exact(x,["version","job","issuerBatch"])&&integer(x.issuerBatch,1,100)?{version:1,job,issuerBatch:x.issuerBatch}:null;
 }
 if(job==="luna")return exact(x,["version","job","lunaTop","lunaFocus"])&&integer(x.lunaTop,1,15)&&focus(x.lunaFocus)?{version:1,job,lunaTop:x.lunaTop,lunaFocus:x.lunaFocus}:null;
 return exact(x,["version","job"])?{version:1,job}:null;
}
export function dueWorkflowJobs(p:WorkflowPolicy,when:Date):WorkflowJob[]{
 if(!Number.isFinite(when.valueOf()))return [];
 const time=when.toISOString().slice(11,16);
 return workflowJobs.filter(job=>p.jobs[job].enabled&&(job==="issuer"?issuerSlotStart(when)!==null&&when.getUTCMinutes()%30===0:p.jobs[job].at===time));
}
