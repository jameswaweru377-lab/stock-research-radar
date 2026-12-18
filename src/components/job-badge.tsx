import {currentJobStatus} from "../lib/job-status.server";
import {stateLabel,type JobKey} from "../lib/job-heartbeat";
/** Small status dot for the background job behind a card: Online, Waiting, Problem or Off. */
export async function JobBadge({job}:{job:JobKey}){
 const {state,minutesAgo:mins}=await currentJobStatus(job);
 const title=mins===null?"No run recorded yet":"Last ran "+(mins<90?mins+" min":Math.round(mins/60)+" h")+" ago";
 return <span className="job-dot" data-state={state} title={title}>{stateLabel[state]}</span>;
}
