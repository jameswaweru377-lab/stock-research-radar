import type {SnapshotBucket} from "./store";
import type {Env} from "./snapshot";
import {fetchSecFundamentals,secFramesKey,type SecFundamentalsFile} from "../../src/lib/market/sec-fundamentals";
import {runDataCheck,type AiBinding} from "../../src/lib/market/sec-data-check";
import {phaseChanges,validPhaseChanges,type PhaseChangesFile} from "../../src/lib/market/phase-changes";

// Schema 6: frames add consolidated profit, minority share and basic-and-diluted shares (#714), so rebuild once early.
const schema="6",key=secFramesKey,changesKey="fundamentals/phase-changes-v1.json",maxSize=12*1024*1024,week=7*86400000,retryAfter=6*3600000;
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
type Head=NonNullable<Awaited<ReturnType<SnapshotBucket["head"]>>>;
type Cached={etag:string;file:SecFundamentalsFile;hasIssuerIds:boolean};
let memo:Cached|undefined,lastFailure=0;
const hasIssuerIds=(file:SecFundamentalsFile)=>{
 const rows=Object.values(file.byTicker);
 return rows.length>0&&rows.every(row=>typeof row?.cik==="string"&&/^\d{10}$/.test(row.cik)&&row.cik!=="0000000000");
};

/** Cached per R2 etag; old files remain readable for callers that don't require issuer IDs. */
async function readAtHead(bucket:SnapshotBucket,head:Head|null):Promise<Cached|null>{
 if(!head||head.size<1||head.size>maxSize)return null;
 if(memo?.etag===head.etag)return memo;
 const body=await bucket.get(key,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 if(!body?.arrayBuffer)return null;
 const file=JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as SecFundamentalsFile;
 if(file?.version!==1||!Number.isFinite(Date.parse(file.fetchedAt))||!file.byTicker||typeof file.byTicker!=="object"||Array.isArray(file.byTicker))return null;
 memo={etag:head.etag,file,hasIssuerIds:hasIssuerIds(file)};return memo;
}

export async function readFundamentals(bucket:SnapshotBucket):Promise<SecFundamentalsFile|null>{
 return (await readAtHead(bucket,await bucket.head(key)))?.file??null;
}

/** Weekly refresh, or one early rebuild of a cache that predates verified issuer IDs.
 * Rejoin fresh SEC frames by CIK instead of stamping today's ticker mapping onto old facts. */
export async function refreshFundamentals(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch,wait=sleep,ai?:AiBinding){
 const agent=env.SEC_USER_AGENT?.trim();if(!agent||!/@/.test(agent))return null;
 const head=await bucket.head(key);
 const fetchedAt=Date.parse(head?.customMetadata?.fetchedAt??"");
 const age=now.valueOf()-fetchedAt,fresh=Number.isFinite(age)&&age>=0&&age<week;
 if(now.valueOf()-lastFailure<retryAfter)return null;
 const cached=await readAtHead(bucket,head).catch(()=>null);
 if(fresh&&head?.customMetadata?.schema===schema&&cached?.hasIssuerIds)return null;
 const earlyRepair=!!head&&fresh;
 try{
  const file=await fetchSecFundamentals(agent,fetcher,now,wait);
  if(!hasIssuerIds(file))throw Error("SEC fundamentals issuer IDs incomplete");
  // A compatibility rebuild must not add AI usage or issue another weekly phase alert.
  file.checks=await runDataCheck(file.byTicker,earlyRepair?undefined:ai);
  if(earlyRepair)for(const [ticker,check] of Object.entries(cached?.file.checks??{})){
   if(check.verdict==="likely-error"&&Object.hasOwn(file.byTicker,ticker))file.checks[ticker]=check;
  }
  const bytes=new TextEncoder().encode(JSON.stringify(file));if(bytes.length>maxSize)throw Error("Fundamentals file size limit");
  const stored=await bucket.put(key,bytes,{customMetadata:{fetchedAt:file.fetchedAt,fiscalYear:file.fiscalYear,schema},onlyIf:head?{etagMatches:head.etag}:{etagDoesNotMatch:"*"}});
  if(!stored)return null; // Another refresh won. Do not log success or emit phase changes for this file.
  // Phase moves since last week's file, for watchlist alerts. A failure here never loses the new file.
  if(cached&&!earlyRepair)try{await writePhaseChanges(bucket,cached.file,file);}catch(error){console.error("phase changes failed",error instanceof Error?error.message:"Unknown error");}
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
