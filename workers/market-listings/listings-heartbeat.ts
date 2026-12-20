import {jobKey,recordBeat} from "../../src/lib/job-heartbeat";
import {lastCompletedSipSession} from "../../src/lib/studio/market-session";
import {momentumPublishedForSession} from "./momentum";
import {readHead,type SnapshotBucket} from "./store";

/** The app reads this same R2 bucket. A successful cron invocation alone does not establish freshness. */
export async function recordListingsStatus(bucket:SnapshotBucket,at:Date,refreshOk:boolean){
 let ok=false;
 if(refreshOk)try{
  const expected=lastCompletedSipSession(at);
  const head=expected?await readHead(bucket):null;
  ok=!!expected&&head?.customMetadata?.session===expected&&await momentumPublishedForSession(bucket,expected);
 }catch{/* use a problem heartbeat if coverage could not be established */}
 const stamp=at.toISOString();
 await recordBeat({put:async(_key,value)=>{
  const key=jobKey("listings"),previous=await bucket.head(key);
  if(previous?.customMetadata?.at&&previous.customMetadata.at>stamp)return null;
  return bucket.put(key,new TextEncoder().encode(value),{
   customMetadata:{at:stamp},onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:"*"},
  });
 }},"listings",ok,at);
}
