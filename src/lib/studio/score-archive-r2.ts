/** Daily Durable v2.2 score archive kept in the site's own R2 bucket, so scores are saved without the old Supabase store. */
import {gzipSync} from "node:zlib";
import {getCloudflareContext} from "@opennextjs/cloudflare";
import {captureScoreArchive,validateScoreArchive,DURABLE_SCORE_ARCHIVE_RETAINED_SESSIONS,type ScoreArchive} from "./score-validation";
import type {StudioSnapshot} from "./types";
import {captureShadowArchive} from "./lifecycle-shadow";

type Obj={text():Promise<string>};
export type ArchiveBucket={
 head(key:string):Promise<unknown|null>;
 get(key:string):Promise<Obj|null>;
 put(key:string,value:string|Uint8Array,options?:{httpMetadata?:{contentType?:string;contentEncoding?:string}}):Promise<unknown>;
 list(options:{prefix:string;limit?:number;cursor?:string}):Promise<{objects:{key:string}[];truncated:boolean;cursor?:string}>;
};
const SCORES="research/score-archive/durable-v2.2/",INPUTS="research/snapshot-inputs/",SHADOW="research/score-archive/lifecycle-v1-shadow/";

export function archiveBucket():ArchiveBucket|undefined{
 try{return (getCloudflareContext().env as unknown as {RESEARCH_ARCHIVE?:ArchiveBucket}).RESEARCH_ARCHIVE;}catch{return undefined;}
}

/** Saves today's scores once per session. Returns the session saved, or null when the snapshot is not eligible or already saved. */
export async function saveScoreDay(bucket:ArchiveBucket,snapshot:StudioSnapshot,now=new Date()):Promise<string|null>{
 const archive=captureScoreArchive(snapshot,now,"durable-v2.2");
 if(!archive)return null;
 const key=SCORES+archive.session+".json";
 if(await bucket.head(key))return null;
 // The raw inputs (prices, filings figures, news) let a later formula be re-scored on the same day's evidence.
 await bucket.put(INPUTS+archive.session+".json.gz",gzipSync(JSON.stringify(snapshot)),{httpMetadata:{contentType:"application/json",contentEncoding:"gzip"}});
 await bucket.put(key,JSON.stringify(archive),{httpMetadata:{contentType:"application/json"}});
 // Lifecycle shadow score for the pre-registered forward test; a failure here never blocks the live archive.
 try{await bucket.put(SHADOW+archive.session+".json",JSON.stringify(captureShadowArchive(snapshot.companies,archive.session,snapshot.generatedAt)),{httpMetadata:{contentType:"application/json"}});}catch{/* retried with the next session */}
 return archive.session;
}

export async function readScoreDays(bucket:ArchiveBucket):Promise<{status:"stored"|"empty"|"unavailable";records:ScoreArchive[]}>{
 try{
  const keys:string[]=[];let cursor:string|undefined;
  do{const page=await bucket.list({prefix:SCORES,limit:1000,cursor});keys.push(...page.objects.map(o=>o.key));cursor=page.truncated?page.cursor:undefined;}while(cursor);
  const recent=keys.filter(k=>/\d{4}-\d{2}-\d{2}\.json$/.test(k)).sort().slice(-DURABLE_SCORE_ARCHIVE_RETAINED_SESSIONS);
  const records:ScoreArchive[]=[];
  for(const key of recent){
   const row=validateScoreArchive(JSON.parse(await (await bucket.get(key))?.text()??"null"),"durable-v2.2");
   if(row)records.push(row);
  }
  return {status:records.length?"stored":"empty",records};
 }catch{return {status:"unavailable",records:[]};}
}
