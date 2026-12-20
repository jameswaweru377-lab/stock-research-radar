import type {SnapshotBucket} from "./store";
import type {Env} from "./snapshot";
import {fetchSecFundamentals,type SecFundamentalsFile} from "../../src/lib/market/sec-fundamentals";
import {runDataCheck,type AiBinding} from "../../src/lib/market/sec-data-check";
import {phaseChanges,validPhaseChanges,type PhaseChangesFile} from "../../src/lib/market/phase-changes";

const schema="4",key="fundamentals/sec-frames-v1.json",changesKey="fundamentals/phase-changes-v1.json",maxSize=12*1024*1024,week=7*86400000,retryAfter=6*3600000;
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
let memo:{etag:string;file:SecFundamentalsFile}|undefined,lastFailure=0;

/** Cached in memory per isolate by R2 etag, so repeated screener pages parse the file once. */
export async function readFundamentals(bucket:SnapshotBucket):Promise<SecFundamentalsFile|null>{
 const head=await bucket.head(key);if(!head||head.size<1||head.size>maxSize)return null;
 if(memo?.etag===head.etag)return memo.file;
 const body=await bucket.get(key,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 if(!body?.arrayBuffer)return null;
 const file=JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as SecFundamentalsFile;
 if(file?.version!==1||!Number.isFinite(Date.parse(file.fetchedAt))||!file.byTicker||typeof file.byTicker!=="object")return null;
 memo={etag:head.etag,file};return file;
}

/** Weekly refresh from the scheduled handler only. A failed download keeps the last good
 * file and waits six hours before trying again, so SEC is not asked every 15 minutes. */
export async function refreshFundamentals(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch,wait=sleep,ai?:AiBinding){
 const agent=env.SEC_USER_AGENT?.trim();if(!agent||!/@/.test(agent))return null;
 const head=await bucket.head(key);
 const fetchedAt=Date.parse(head?.customMetadata?.fetchedAt??"");
 // A file written before the current schema (dividends, quarters, share-class marks, lifecycle inputs) is refreshed on the next run.
 if(Number.isFinite(fetchedAt)&&now.valueOf()-fetchedAt<week&&head?.customMetadata?.schema===schema)return null;
 if(now.valueOf()-lastFailure<retryAfter)return null;
 try{
  const previous=await readFundamentals(bucket).catch(()=>null);
  const file=await fetchSecFundamentals(agent,fetcher,now,wait);
  file.checks=await runDataCheck(file.byTicker,ai);
  const bytes=new TextEncoder().encode(JSON.stringify(file));if(bytes.length>maxSize)throw Error("Fundamentals file size limit");
  await bucket.put(key,bytes,{customMetadata:{fetchedAt:file.fetchedAt,fiscalYear:file.fiscalYear,schema},onlyIf:head?{etagMatches:head.etag}:{etagDoesNotMatch:"*"}});
  // Phase moves since last week's file, for watchlist alerts. A failure here never loses the new file.
  if(previous)try{await writePhaseChanges(bucket,previous,file);}catch(error){console.error("phase changes failed",error instanceof Error?error.message:"Unknown error");}
  const held=Object.values(file.checks).filter(c=>c.verdict==="likely-error").length;
  return {fiscalYear:file.fiscalYear,companies:Object.keys(file.byTicker).length,heldBack:held};
 }catch(error){
  // Keep the last good file; wait before asking SEC again (per isolate).
  lastFailure=now.valueOf();
  throw error;
 }
}

async function writePhaseChanges(bucket:SnapshotBucket,previous:SecFundamentalsFile,next:SecFundamentalsFile){
 const out:PhaseChangesFile={version:1,fetchedAt:next.fetchedAt,previousFetchedAt:previous.fetchedAt,fiscalYear:next.fiscalYear,previousFiscalYear:previous.fiscalYear,changes:phaseChanges(previous,next)};
 const head=await bucket.head(changesKey);
 await bucket.put(changesKey,new TextEncoder().encode(JSON.stringify(out)),{customMetadata:{fetchedAt:out.fetchedAt},onlyIf:head?{etagMatches:head.etag}:{etagDoesNotMatch:"*"}});
}
/** The latest weekly phase moves, or null before the first comparison. */
export async function readPhaseChanges(bucket:SnapshotBucket):Promise<PhaseChangesFile|null>{
 const head=await bucket.head(changesKey);if(!head||head.size<1||head.size>4*1024*1024)return null;
 const body=await bucket.get(changesKey,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 if(!body?.arrayBuffer)return null;
 const file=JSON.parse(new TextDecoder().decode(await body.arrayBuffer()));
 return validPhaseChanges(file)?file:null;
}
