/** Freshness checks for the 3-hourly health probe. Each answers true when its data is current, never with the data. */
import {archiveBucket} from "./studio/score-archive-r2";
import {currentJobStatus} from "./job-status.server";
import {jobSpecs,type JobKey} from "./job-heartbeat";
import {secFramesKey} from "./market/sec-fundamentals";
import {readUsdKes} from "./exchange-rate.server";

const DAY=86_400_000;
/** The listings Worker refreshes the SEC frames weekly; two spare days cover one failed retry window. */
export const secFiguresMaxAgeMs=9*DAY;
type HeadBucket={head(key:string):Promise<unknown>};

/** A job shown as Problem on the Tools page fails the probe; Online, Waiting and Off pass. */
export async function backgroundJobsHealthy(now=new Date(),status=currentJobStatus):Promise<boolean>{
 const states=await Promise.all((Object.keys(jobSpecs) as JobKey[]).map(job=>status(job,now)));
 return states.every(s=>s.state!=="problem");
}

/** False when the weekly SEC figures are missing, undated or more than nine days old. */
export async function secFiguresFresh(now=new Date(),bucket:HeadBucket|undefined=archiveBucket()):Promise<boolean>{
 const head=await bucket?.head(secFramesKey) as {customMetadata?:Record<string,string>}|null|undefined;
 const age=now.valueOf()-Date.parse(head?.customMetadata?.fetchedAt??"");
 return Number.isFinite(age)&&age>=-5*60_000&&age<=secFiguresMaxAgeMs;
}

export async function exchangeRateFresh(read=readUsdKes):Promise<boolean>{
 return (await read()).stale===false;
}
