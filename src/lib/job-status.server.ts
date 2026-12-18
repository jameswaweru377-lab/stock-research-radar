import {archiveBucket} from "./studio/score-archive-r2";
import {jobState,readBeat,type JobKey,type JobState} from "./job-heartbeat";
/** Reads one job's heartbeat. The nightly screen shows Off until its switch is on. */
export async function currentJobStatus(job:JobKey,now=new Date()):Promise<{state:JobState;minutesAgo:number|null}>{
 const beat=await readBeat(archiveBucket(),job);
 return {state:jobState(job,beat,now,job!=="screen"||process.env.RADAR_WORKFLOW_ENABLED==="true"),minutesAgo:beat?Math.max(0,Math.round((now.valueOf()-Date.parse(beat.at))/60000)):null};
}
