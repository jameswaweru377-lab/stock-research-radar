import {marketSessionOpen} from "./studio/market-session";
/** One small R2 object per background job, so concurrent jobs never overwrite each other. */
export type JobKey="screen"|"scores"|"paper"|"movers"|"alerts";
export type Beat={at:string;ok:boolean};
export type JobState="online"|"waiting"|"problem"|"off";
export const jobSpecs:Record<JobKey,{maxAgeMin:number;marketOnly?:boolean}>={
 screen:{maxAgeMin:45,marketOnly:true}, // runs every 30 min while the US market is open
 scores:{maxAgeMin:26*60},              // 07:00 and 13:00 UTC daily
 paper:{maxAgeMin:26*60},
 movers:{maxAgeMin:26*60},              // pick near the NY close, updates 07:00 and 13:00 UTC
 alerts:{maxAgeMin:30},                 // every 15 min
};
export const jobKey=(job:JobKey)=>"status/jobs/"+job+".json";
type Put={put(key:string,value:string):Promise<unknown>};
export async function recordBeat(bucket:Put|undefined,job:JobKey,ok:boolean,now=new Date()){
 if(!bucket)return;
 try{await bucket.put(jobKey(job),JSON.stringify({at:now.toISOString(),ok}satisfies Beat));}catch{/* status is best effort and must never fail a job */}
}
/** Online = ran on time; waiting = not due yet (or never ran); problem = last run failed; off = switched off. */
export function jobState(job:JobKey,beat:Beat|null,now:Date,enabled=true):JobState{
 if(!enabled)return "off";
 const spec=jobSpecs[job];
 if(beat&&!beat.ok)return "problem";
 const age=beat?(now.valueOf()-Date.parse(beat.at))/60000:Infinity;
 if(beat&&age<=spec.maxAgeMin)return "online";
 return "waiting";
}
export async function readBeat(bucket:{get(key:string):Promise<{text():Promise<string>}|null>}|undefined,job:JobKey):Promise<Beat|null>{
 try{
  const v=JSON.parse(await (await bucket?.get(jobKey(job)))?.text()??"null");
  return v&&typeof v.at==="string"&&typeof v.ok==="boolean"&&Number.isFinite(Date.parse(v.at))?v:null;
 }catch{return null;}
}
export const stateLabel:Record<JobState,string>={online:"Online",waiting:"Waiting",problem:"Problem",off:"Off"};
