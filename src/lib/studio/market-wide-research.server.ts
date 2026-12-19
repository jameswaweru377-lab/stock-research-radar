/** Server-only, bounded, no-AI financial research over the SEC issuer directory. */
import { unstable_cache } from "next/cache";
import { gzipSync,gunzipSync } from "node:zlib";
import { getSecDiscoveryCatalog,type SecListingAssociation } from "../sec/discovery-catalog";
import type { SecArchiveRows } from "../sec/historical-archive";
import { getSecResearchByAssociation } from "../sec/service";
import { sharedSecLimiterConfigured } from "../sec/shared-limiter";
import { assessFundamentals } from "./fundamentals";
import { discoveredSector } from "./research-candidates";
import { collectBoundedEvidence } from "./fundamental-batch";
import {issuerSlotStart,parseIssuerGrant,ISSUER_SLOT_LIMIT,type IssuerGrant} from "./issuer-slot";
import { dailyReportConfig } from "./daily-report-server";
import { ISSUER_SCREEN_BATCH,ISSUER_SCREEN_MAX_RECORDS,planIssuerScreen,summarizeIssuerScreen,validateIssuerScreenRecord,type IssuerScreenRecord,type IssuerScreenCoverage } from "./market-wide-research";
type Config=NonNullable<ReturnType<typeof dailyReportConfig>>;
type ReadResult={status:"ok"|"unavailable";records:IssuerScreenRecord[]};
type ClaimResult="claimed"|"already-run"|"unavailable";
const MAX_BYTES=8*1024*1024;
const unavailableRead=():ReadResult=>({status:"unavailable",records:[]});
async function rpc(name:"radar_studio_issuer_screen_read"|"radar_studio_issuer_screen_claim"|"radar_studio_issuer_screen_write"|"radar_studio_archive_issuer_batch"|"radar_studio_issuer_slot_claim"|"radar_studio_issuer_slot_write"|"radar_studio_archive_issuer_slot",params:Record<string,unknown>,config:Config,fetcher=fetch):Promise<unknown>{
 const response=await fetcher(config.url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({...params,p_token:config.token}),cache:"no-store",redirect: "manual",signal:AbortSignal.timeout(8000)});
 if(!response.ok||!response.body||Number(response.headers.get("content-length"))>MAX_BYTES)throw Error("Issuer screen store unavailable");
 const reader=response.body.getReader(),decoder=new TextDecoder();let bytes=0,value="";
 try{for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>MAX_BYTES){await reader.cancel();throw Error("Oversized issuer screen response")}value+=decoder.decode(next.value,{stream:true})}return JSON.parse(value+decoder.decode())}
 finally{reader.releaseLock()}
}
export async function readIssuerScreen(config=dailyReportConfig(),fetcher:typeof fetch=fetch,now=new Date()):Promise<ReadResult>{
 if(!config)return unavailableRead();
 try{
  const raw=await rpc("radar_studio_issuer_screen_read",{},config,fetcher);
  if(!Array.isArray(raw)||raw.length>ISSUER_SCREEN_MAX_RECORDS)return unavailableRead();
  const records:IssuerScreenRecord[]=[],seen=new Set<string>();
  for(const value of raw){const record=validateIssuerScreenRecord(value,now);if(!record||seen.has(record.cik))return unavailableRead();seen.add(record.cik);records.push(record);}
  return {status:"ok",records};
 }catch{return unavailableRead();}
}
const cachedScreen=unstable_cache(async()=>{
 const result=await readIssuerScreen();
 if(result.status!=="ok")throw Error("Issuer screen store unavailable");
 return gzipSync(JSON.stringify(result)).toString("base64");
},["market-wide-issuer-screen-v1"],{revalidate:600});
export async function getIssuerScreen():Promise<ReadResult>{
 try{return process.env.NODE_ENV==="test"?await readIssuerScreen():JSON.parse(gunzipSync(Buffer.from(await cachedScreen(),"base64")).toString("utf8")) as ReadResult;}
 catch{return unavailableRead();}
}
export async function claimIssuerScreen(config:Config,fetcher=fetch):Promise<ClaimResult>{
 try{const result=await rpc("radar_studio_issuer_screen_claim",{},config,fetcher);return result==="claimed"||result==="already-run"?result:"unavailable";}
 catch{return "unavailable";}
}
export async function writeIssuerScreen(records:IssuerScreenRecord[],config:Config,fetcher=fetch):Promise<boolean>{
 if(records.length>ISSUER_SCREEN_BATCH||records.some(row=>!validateIssuerScreenRecord(row)))return false;
 try{return await rpc("radar_studio_issuer_screen_write",{p_records:records},config,fetcher)==="stored";}
 catch{return false;}
}
export async function assessIssuerScreen(row:SecListingAssociation,load=getSecResearchByAssociation,clock=()=>new Date()):Promise<IssuerScreenRecord>{
 const blank=(status:"unavailable"|"unsupported"):IssuerScreenRecord=>({symbol:row.symbol,cik:row.cik,attemptedAt:clock().toISOString(),status,asOf:null,sic:null,financialScore:null,growthScore:null,revenueGrowth:null,profitGrowth:null,freeCashFlow:null,debtToAssets:null});
 try{
  const sec=await load(row);
  if(sec.status!=="ok"||sec.cik!==row.cik||sec.symbol!==row.symbol||!sec.identity||
    !sec.identity.listings.some(l=>l.symbol===row.symbol&&l.exchange.toUpperCase()===row.exchange.toUpperCase()))return blank("unavailable");
  if(sec.identity.entityType!=="operating"||!discoveredSector(sec.identity.sic))return blank("unsupported");
  // No price used for this stage. It is financial quality/growth screening only.
  const now=clock(),f=assessFundamentals(row.symbol,sec,null,now);
  if(f.status==="unavailable")return blank("unavailable");
  const screened:IssuerScreenRecord={symbol:row.symbol,cik:row.cik,attemptedAt:now.toISOString(),
    status:f.financialScore!==null&&f.growthScore!==null&&f.asOf?"verified":"incomplete",
    asOf:f.asOf,sic:sec.identity.sic,financialScore:f.financialScore,growthScore:f.growthScore,revenueGrowth:f.revenueGrowth,profitGrowth:f.profitGrowth,freeCashFlow:f.freeCashFlow,debtToAssets:f.debtToAssets};
  return validateIssuerScreenRecord(screened,now)??blank("unavailable");
 }catch{return blank("unavailable");}
}
export async function runIssuerScreen(deps:{
 catalog:SecListingAssociation[];records:IssuerScreenRecord[];claim:()=>Promise<ClaimResult>;
 assess:(row:SecListingAssociation)=>Promise<IssuerScreenRecord>;write:(records:IssuerScreenRecord[])=>Promise<boolean>;clock?:()=>Date;limit?:number;
}):Promise<{status:"completed"|"already-run"|"unavailable";planned:number;stored:number}>{
 const now=deps.clock?.()??new Date();
 const batch=planIssuerScreen(deps.catalog,deps.records,now,deps.limit);
 if(!batch.length)return {status:"unavailable",planned:0,stored:0};
 const claim=await deps.claim();
 if(claim!=="claimed")return {status:claim,planned:0,stored:0};
 // The job allows a hard ceiling of 100 issuers per NY day across both hosts;
 // existing shared SEC request-start gate applies to every outbound request.
 const byCik=new Map(batch.map(row=>[row.cik,row]));
 const completed=await collectBoundedEvidence(batch.map(row=>row.cik),4,150_000,cik=>deps.assess(byCik.get(cik)!));
 const ended=deps.clock?.()??new Date();
 const records=batch.flatMap(row=>{const evidence=validateIssuerScreenRecord(completed.get(row.cik),ended);return evidence&&evidence.cik===row.cik&&evidence.symbol===row.symbol?[evidence]:[];});
 const stored=await deps.write(records);
 return {status:stored?"completed":"unavailable",planned:batch.length,stored:stored?records.length:0};
}
export async function runDailyIssuerScreen(limit=ISSUER_SCREEN_BATCH){
 const config=dailyReportConfig();
 if(!config||config.token===process.env.CRON_SECRET||!sharedSecLimiterConfigured())return {status:"unavailable" as const,planned:0,stored:0};
 const archive=await readIssuerScreen(config);
 if(archive.status!=="ok")return {status:"unavailable" as const,planned:0,stored:0};
 const result=await getSecDiscoveryCatalog();
 if(result.status!=="ok")return {status:"unavailable" as const,planned:0,stored:0};
 const evidence=new Map<string,SecArchiveRows>();
 return runIssuerScreen({
  catalog:result.catalog.records,records:archive.records,limit,claim:()=>claimIssuerScreen(config),
  assess:row=>assessIssuerScreen(row,async association=>{
   const sec=await getSecResearchByAssociation(association,true);
   if(sec.status==="ok"&&sec.archive)evidence.set(association.cik,sec.archive);
   return sec;
  }),
  write:async rows=>{
   const stored=await writeIssuerScreen(rows,config);
   if(!stored)return false;
   const completed=rows.flatMap(row=>{
    const value=evidence.get(row.cik);
    return value?[value]:[];
   });
   if(completed.length) {
    try {
     await rpc("radar_studio_archive_issuer_batch",{
      p_filings:completed.map(row=>row.filing),p_facts:completed.flatMap(row=>row.facts),
     },config);
    }catch{
     // The screen has been committed. Archive failure must not invalidate that run.
     console.warn("Historical SEC archive write unavailable");
    }
   }
   return true;
  },
 });
}
export async function getIssuerScreenCoverage():Promise<IssuerScreenCoverage|null>{
 const [archive,result]=await Promise.all([getIssuerScreen(),getSecDiscoveryCatalog()]);
 return archive.status==="ok"&&result.status==="ok"?summarizeIssuerScreen(result.catalog.records,archive.records):null;
}


type SlotDependencies={
 catalog:()=>Promise<{status:"ok"|"unavailable";records:SecListingAssociation[]}>;
 read:()=>Promise<ReadResult>;
 assess:(row:SecListingAssociation)=>Promise<IssuerScreenRecord>;
 write:(records:IssuerScreenRecord[],attempted:number,cpuMs:number,wallMs:number)=>Promise<boolean>;
 clock?:()=>Date;cpu:()=>number;
};
/** No provider work without a durable grant; each issuer checks the reserved CPU
 * budget before starting. Failed/unfinished grants retain their full reservation. */
export async function runReservedIssuerSlot(grant:IssuerGrant,deps:SlotDependencies){
 if(grant.status!=="claimed")return {status:grant.status,planned:0,stored:0};
 const start=Date.now();
 let attempted=0,planned=0,failed=false;
 let records:IssuerScreenRecord[]=[];
 try{
  const archive=await deps.read();
  const catalog=archive.status==="ok"&&deps.cpu()<grant.cpuBudgetMs?await deps.catalog():{status:"unavailable" as const,records:[]};
  if(archive.status!=="ok"||catalog.status!=="ok"){failed=true;attempted=grant.limit;}
  else {
   const now=deps.clock?.()??new Date();
   const batch=planIssuerScreen(catalog.records,archive.records,now,grant.limit,true);
   planned=batch.length;
   const byCik=new Map(batch.map(row=>[row.cik,row]));
   const completed=await collectBoundedEvidence(batch.map(row=>row.cik),2,120_000,async cik=>{
    if(deps.cpu()>=grant.cpuBudgetMs)throw Error("Screening CPU reservation reached");
    attempted++;
    return deps.assess(byCik.get(cik)!);
   });
   const ended=deps.clock?.()??new Date();
   records=batch.flatMap(row=>{const value=validateIssuerScreenRecord(completed.get(row.cik),ended);return value&&value.cik===row.cik&&value.symbol===row.symbol?[value]:[];});
  }
 }catch{failed=true;attempted=grant.limit;records=[];}
 const stored=await deps.write(records,attempted,Math.ceil(deps.cpu()),Math.max(1,Date.now()-start));
 return {status:!stored||failed?"unavailable":planned===0?"idle":records.length<planned?"partial":"completed",planned,stored:stored?records.length:0};
}
// Cloudflare's free plan allows 50 outside requests per run. Each company costs 4 or more (2 SEC
// files plus a rate-gate check each), and saving the results needs some of what is left.
// shortcut: 7 per half hour (about 90 a day); raise only on a paid plan or with fewer requests per company.
const SLOT_BATCH_PER_RUN=7;
export async function runSlotIssuerScreen(limit=ISSUER_SLOT_LIMIT){
 const slot=issuerSlotStart(new Date());
 if(!slot)return {status:"closed",planned:0,stored:0};
 const config=dailyReportConfig();
 if(!config||config.token===process.env.CRON_SECRET||!sharedSecLimiterConfigured())return {status:"unavailable",planned:0,stored:0};
 const reservedAt=Date.now();
 // Cloudflare does not implement process.cpuUsage (it throws). There the platform enforces its own
 // CPU limit, so record 0 instead of failing the whole run.
 let cpuStart:NodeJS.CpuUsage|null=null;
 try{cpuStart=process.cpuUsage();}catch{}
 const cpu=()=>{if(!cpuStart)return 0;const {user,system}=process.cpuUsage(cpuStart);return (user+system)/1000;};
 let grant:IssuerGrant;
 try{grant=parseIssuerGrant(await rpc("radar_studio_issuer_slot_claim",{p_slot:slot,p_requested:Math.min(SLOT_BATCH_PER_RUN,Math.max(1,Math.floor(limit)))},config),slot);}
 catch{return {status:"unavailable",planned:0,stored:0};}
 const evidence=new Map<string,SecArchiveRows>();
 return runReservedIssuerSlot(grant,{
  read:()=>readIssuerScreen(config),
  catalog:async()=>{const result=await getSecDiscoveryCatalog();return result.status==="ok"?{status:"ok",records:result.catalog.records}:{status:"unavailable",records:[]};},
  cpu,assess:row=>assessIssuerScreen(row,async association=>{
   const sec=await getSecResearchByAssociation(association,true);
   if(sec.status==="ok"&&sec.archive)evidence.set(association.cik,sec.archive);
   return sec;
  }),
  write:async(rows,attempted,cpuMs)=>{
   try{
    const stored=await rpc("radar_studio_issuer_slot_write",{p_slot:slot,p_records:rows,p_attempted:attempted,p_cpu_ms:cpuMs,p_wall_ms:Math.max(1,Date.now()-reservedAt)},config);
    if(stored!=="stored")return false;
    const completed=rows.flatMap(row=>{const value=evidence.get(row.cik);return value?[value]:[];});
    if(completed.length)try{await rpc("radar_studio_archive_issuer_slot",{p_slot:slot,p_filings:completed.map(row=>row.filing),p_facts:completed.flatMap(row=>row.facts)},config);}
    catch{console.warn("Historical SEC slot archive unavailable");}
    return true;
   }catch{return false;}
  }
 });
}
