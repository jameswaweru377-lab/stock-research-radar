/** The latest research snapshot, saved in the site's R2 bucket so pages read it instantly instead of waiting about a minute for a build. */
import type {ArchiveBucket} from "./score-archive-r2";
import type {StudioSnapshot} from "./types";

const KEY="research/studio-latest.json";
/** Same 15 minutes after which the snapshot withholds rankings as stale (snapshot.ts). */
export const SAVED_FRESH_MS=15*60_000;

export async function readLatest(bucket:Pick<ArchiveBucket,"get">):Promise<StudioSnapshot|null>{
 try{
  const value=JSON.parse(await (await bucket.get(KEY))?.text()??"null");
  return value&&typeof value.generatedAt==="string"&&Number.isFinite(Date.parse(value.generatedAt))&&Array.isArray(value.companies)?value as StudioSnapshot:null;
 }catch{return null;}
}
export const saveLatest=(bucket:Pick<ArchiveBucket,"put">,snapshot:StudioSnapshot)=>bucket.put(KEY,JSON.stringify(snapshot),{httpMetadata:{contentType:"application/json"}});
export const savedIsFresh=(snapshot:StudioSnapshot,now:number)=>now-Date.parse(snapshot.generatedAt)<SAVED_FRESH_MS;
