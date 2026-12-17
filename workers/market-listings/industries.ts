import {assertSecUserAgent} from "../../src/lib/sec/client";
import {fetchWithoutRedirect} from "../../src/lib/fetch-without-redirect";
import type {SnapshotRow} from "../../src/lib/market/listing-snapshot";
import {boundedText,type Env} from "./snapshot";
import {attachSnapshotIndustries,readHead,readRegularCatalog,type SnapshotBucket} from "./store";

/** Each listed company's SEC industry code (SIC), from its own SEC filing record.
 * Filled a few companies at a time in the background, busiest stocks first, and kept
 * for months: a company's industry code rarely changes. Similar companies use it. */
export type IndustryEntry={sic:string|null;description:string|null;checkedAt:string};
export type IndustryFile={version:1;updatedAt:string;industriesVersion:number;idleSession?:string;byCik:Record<string,IndustryEntry>};
export type Industry={sic:string;description:string};
const key="facts/sec/industries-v1.json",day=86400000;
const recheckKnown=180*day,recheckMissing=14*day;
const cikPattern=/^\d{10}$/;

export function parseIndustry(payload:unknown):Industry|null{
 if(!payload||typeof payload!=="object")return null;
 const {sic,sicDescription}=payload as {sic?:unknown;sicDescription?:unknown};
 if(typeof sic!=="string"||!/^\d{4}$/.test(sic)||sic==="0000"||typeof sicDescription!=="string")return null;
 const description=sicDescription.replace(/\s+/g," ").trim();
 return description&&description.length<=120?{sic,description}:null;
}

/** Companies to look up next: listed stocks with an SEC link and a completed session,
 * busiest first, that were never checked or whose last check is old. */
export function industryCandidates(rows:readonly SnapshotRow[],file:IndustryFile|null,now:Date){
 const seen=new Set<string>(),out:string[]=[];
 const sorted=rows.filter(r=>!r.etf&&r.session&&cikPattern.test(r.screen.cik)&&r.screen.cik!=="0000000000").sort((a,b)=>b.session!.volume-a.session!.volume||a.symbol.localeCompare(b.symbol));
 for(const row of sorted){
  const cik=row.screen.cik;if(seen.has(cik))continue;seen.add(cik);
  const entry=file?.byCik[cik],age=entry?now.valueOf()-Date.parse(entry.checkedAt):Infinity;
  if(!entry||!Number.isFinite(age)||age>=(entry.sic?recheckKnown:recheckMissing))out.push(cik);
 }
 return out;
}

/** Copy known industries onto rows. Returns the rows unchanged when nothing differs. */
export function attachIndustryRows(rows:readonly SnapshotRow[],file:IndustryFile|null){
 let changed=0;
 const updated=rows.map((row):SnapshotRow=>{
  const entry=!row.etf&&cikPattern.test(row.screen.cik)?file?.byCik[row.screen.cik]:undefined;
  const next=entry?.sic&&entry.description?{sic:entry.sic,description:entry.description}:undefined;
  if(next?.sic===row.industry?.sic&&next?.description===row.industry?.description)return row;
  changed++;
  if(!next){const {industry:_,...rest}=row;void _;return rest;}
  return {...row,industry:next};
 });
 return {rows:changed?updated:rows as SnapshotRow[],changed};
}

export async function readIndustries(bucket:SnapshotBucket):Promise<{file:IndustryFile;etag:string}|null>{
 const head=await bucket.head(key);if(!head||head.size<1||head.size>8*1024*1024)return null;
 const body=await bucket.get(key,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 if(!body?.arrayBuffer)return null;
 try{const file=JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as IndustryFile;return file?.version===1&&file.byCik&&typeof file.byCik==="object"?{file,etag:head.etag}:null;}catch{return null;}
}
async function writeIndustries(bucket:SnapshotBucket,file:IndustryFile,etag?:string){
 return !!await bucket.put(key,new TextEncoder().encode(JSON.stringify(file)),{customMetadata:{updatedAt:file.updatedAt},onlyIf:etag?{etagMatches:etag}:{etagDoesNotMatch:"*"}});
}

/** Background only. Sequential SEC requests, one start per second, at most `budget` per call.
 * Stops at the first SEC failure (no retry storm). */
export async function fillIndustries(env:Env,bucket:SnapshotBucket,rows:readonly SnapshotRow[],session:string,now:Date,fetcher:typeof fetch=fetch,wait=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms)),budget=10){
 const agent=assertSecUserAgent(env.SEC_USER_AGENT);
 const stored=await readIndustries(bucket);
 const file:IndustryFile=stored?.file??{version:1,updatedAt:now.toISOString(),industriesVersion:0,byCik:{}};
 if(file.idleSession===session)return {requests:0,added:0,remaining:0,industriesVersion:file.industriesVersion};
 const todo=industryCandidates(rows,file,now);
 let requests=0,added=0,changedKnown=false,stopped=false;
 for(const cik of todo){
  if(requests>=budget)break;
  if(requests)await wait(1000);
  requests++;
  let industry:Industry|null;
  try{
   const response=await fetchWithoutRedirect("https://data.sec.gov/submissions/CIK"+cik+".json",{headers:{"User-Agent":agent,Accept:"application/json"},signal:AbortSignal.timeout(15000)},fetcher);
   // No SEC record for this CIK: remember that, and look again in two weeks.
   if(response.status===404){await response.body?.cancel().catch(()=>{});industry=null;}
   else industry=parseIndustry(JSON.parse(await boundedText(response,8*1024*1024)));
  }catch{stopped=true;break;}
  const old=file.byCik[cik];
  if((old?.sic??null)!==(industry?.sic??null)||(old?.description??null)!==(industry?.description??null))changedKnown=true;
  file.byCik[cik]={sic:industry?.sic??null,description:industry?.description??null,checkedAt:now.toISOString()};added++;
 }
 const remaining=Math.max(0,todo.length-added);
 if(changedKnown)file.industriesVersion++;
 if(!remaining&&!stopped)file.idleSession=session;else delete file.idleSession;
 if(added||file.idleSession!==stored?.file.idleSession){file.updatedAt=now.toISOString();await writeIndustries(bucket,file,stored?.etag);}
 return {requests,added,remaining,industriesVersion:file.industriesVersion};
}

/** Look up the next few companies, then copy what is known onto today's published rows.
 * `attach` false skips the rewrite (the caller attaches later, once). */
export async function refreshIndustries(env:Env,bucket:SnapshotBucket,now:Date,{budget=10,attach=true,fetcher=fetch,wait}:{budget?:number;attach?:boolean;fetcher?:typeof fetch;wait?:(ms:number)=>Promise<void>}={}){
 const head=await readHead(bucket);if(!head)return null;
 // Nothing left to look up for this session and the rows already carry it: skip the catalog read.
 const before=await readIndustries(bucket);
 if(before?.file.idleSession&&before.file.idleSession===head.customMetadata?.session&&head.customMetadata?.industriesAt===String(before.file.industriesVersion))return {requests:0,added:0,remaining:0,industriesVersion:before.file.industriesVersion,attached:false,changedRows:0};
 const catalog=await readRegularCatalog(bucket);if(!catalog)return null;
 const filled=await fillIndustries(env,bucket,catalog.rows,catalog.session,now,fetcher,wait,budget);
 if(!attach)return {...filled,attached:false,changedRows:0};
 const current=await readIndustries(bucket);if(!current)return {...filled,attached:false,changedRows:0};
 const latest=await readHead(bucket);if(!latest)return {...filled,attached:false,changedRows:0};
 const result=await attachSnapshotIndustries(bucket,latest,rows=>attachIndustryRows(rows,current.file),String(current.file.industriesVersion));
 return {...filled,attached:result.stored,changedRows:result.changed};
}
