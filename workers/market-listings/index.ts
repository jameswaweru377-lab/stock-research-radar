import {WorkerEntrypoint} from "cloudflare:workers";
import {timingSafeEqual} from "node:crypto";
import {buildSnapshot,loadSecAssociations,secAssociationsEnabled,type Env} from "./snapshot";
import {createRawArchive,pruneRaw,rawBucket,recordingFetcher} from "./raw-archive";
import {publishSnapshot,readHead,readSnapshot,upgradeSnapshotIndex,repairSnapshotAssociations,snapshotIndexVersion,type SnapshotBucket} from "./store";
import {buildExtended,backfillExtended,readExtended,readAlertSnapshot} from "./extended";
import {buildCheap,buildMomentum,readQuality,readBeta,readMomentum,readStrongButDown,readStrongRising,readStrongSet,readCheapStocks} from "./momentum";
import {buildScreenerTrends} from "./screener-trends";
import {readEarnings,refreshEarnings} from "./momentum-earnings";
import {ewomFor,listFromStore,readEwom,readEwomList} from "./ewom";
import {readSince,refreshSince} from "./ewom-since";
import {readPublishedRecord,readTrack,refreshPublishedRecord,refreshTrack} from "./ranked-track";
import {trackTotals} from "../../src/lib/market/ranked-track";
import {readFundamentals,readPhaseChanges,refreshFundamentals} from "./fundamentals";
import {attachIndustryRows,readIndustries,refreshIndustries} from "./industries";
import type {AiBinding} from "../../src/lib/market/sec-data-check";
import {isPhase,isSnapshotPhase} from "../../src/lib/market/extended-listings";
import {lastCompletedSipSession} from "../../src/lib/studio/market-session";
import {recordListingsStatus} from "./listings-heartbeat";
type Bindings=Env & {LISTINGS:SnapshotBucket};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
function authorized(request:Request,token:string|undefined){const header=request.headers.get("authorization");return !!token&&/^[A-Za-z0-9_-]{32,200}$/.test(token)&&!!header&&Buffer.byteLength(header)===token.length+7&&timingSafeEqual(Buffer.from(header),Buffer.from("Bearer "+token));}
let pending:Promise<unknown>|undefined;
export async function refresh(env:Bindings,now=new Date()){
 if(pending)return pending;
 pending=(async()=>{
  const previous=await readHead(env.LISTINGS),session=lastCompletedSipSession(now);
  if(!session)return {status:"unchanged",session};
  if(previous?.customMetadata?.session&&previous.customMetadata.session>=session){
   if(previous.customMetadata.indexVersion===snapshotIndexVersion){
    if(!secAssociationsEnabled(env))return {status:"unchanged",session};
    const repair=await repairSnapshotAssociations(env.LISTINGS,previous,()=>loadSecAssociations(env,fetch,now));
    return {status:repair.stored?"reindexed":"unchanged",session};
   }
   const {meta,stored}=await upgradeSnapshotIndex(env.LISTINGS,previous);
   return {status:stored?"reindexed":"unchanged",...meta,requests:0};
  }
  const raw=rawBucket(env.LISTINGS),archive=createRawArchive(raw,"alpaca-sip-daily",session,now);
  const {meta,rows}=await buildSnapshot(env,now,recordingFetcher(fetch,archive,url=>url.hostname==="data.alpaca.markets"&&url.pathname==="/v2/stocks/bars"),undefined,env.LISTINGS);
  const oldCovered=Number(previous?.customMetadata?.covered??0),oldTotal=Number(previous?.customMetadata?.total??0);
  if((oldCovered&&meta.covered<oldCovered*0.8)||(oldTotal&&meta.total<oldTotal*0.8))throw Error("Snapshot coverage materially regressed");
  // Carry known SEC industry codes onto the new session's rows, so Similar companies keep matching on industry.
  const industries=secAssociationsEnabled(env)?await readIndustries(env.LISTINGS).catch(()=>null):null;
  const withIndustries=industries?attachIndustryRows(rows,industries.file).rows:rows;
  const stored=await publishSnapshot(env.LISTINGS,meta,withIndustries,previous,industries?String(industries.file.industriesVersion):undefined);
  if(stored){const copy=await archive.finish();if(copy)console.info("raw copies",copy);await pruneRaw(raw,"alpaca-sip-daily",now);}
  console.info("market-listings snapshot",{session:meta.session,covered:meta.covered,total:meta.total,requests:meta.requests,stored});return {status:stored?"published":"unchanged",...meta};
 })().finally(()=>{pending=undefined;});return pending;
}
const worker = {
 async scheduled(controller:{scheduledTime:number},env:Bindings){const now=new Date(controller.scheduledTime);let refreshOk=false;try{const refreshed=await refresh(env,now) as {status?:string}|null|undefined;try{const result=await buildExtended(env,env.LISTINGS,now)??await backfillExtended(env,env.LISTINGS,now);if(result)console.info("extended listings",result);}catch(error){console.error("extended listings refresh failed",error instanceof Error?error.message:"Unknown error");}
  let builtMomentum=false;
  try{const result=await buildMomentum(env,env.LISTINGS,now);if(result){builtMomentum=true;console.info("momentum leaders",result);}}catch(error){console.error("momentum leaders failed",error instanceof Error?error.message:"Unknown error");}
  // Cheap stocks come on the next run after the momentum build, so the two big price downloads never share one run's CPU budget.
  let builtCheap=false;
  if(!builtMomentum)try{const result=await buildCheap(env,env.LISTINGS,now);if(result){builtCheap=true;console.info("cheap stocks",result);}}catch(error){console.error("cheap stocks failed",error instanceof Error?error.message:"Unknown error");}
  try{const result=await refreshSince(env,env.LISTINGS,now);if(result)console.info("ranked since",result);}catch(error){console.error("ranked since failed",error instanceof Error?error.message:"Unknown error");}
  try{const result=await refreshTrack(env,env.LISTINGS,now);if(result)console.info("ranked track",result);}catch(error){console.error("ranked track failed",error instanceof Error?error.message:"Unknown error");}
  try{const result=await refreshPublishedRecord(env,env.LISTINGS,now);if(result)console.info("ranked published record",result);}catch(error){console.error("ranked published record failed",error instanceof Error?error.message:"Unknown error");}
  try{await readEwomList(env.LISTINGS);}catch(error){console.error("ranked list warm failed",error instanceof Error?error.message:"Unknown error");}
  try{const file=await readMomentum(env.LISTINGS);if(file){const result=await refreshEarnings(env,env.LISTINGS,file.rows.map(r=>r.symbol),now);if(result?.updated)console.info("momentum earnings",result);}}catch(error){console.error("momentum earnings failed",error instanceof Error?error.message:"Unknown error");}
  try{
   const raw=rawBucket(env.LISTINGS),archive=createRawArchive(raw,"sec-frames",now.toISOString().slice(0,10),now);
   const result=await refreshFundamentals(env,env.LISTINGS,now,recordingFetcher(fetch,archive,url=>url.hostname==="data.sec.gov"||url.hostname==="www.sec.gov"),undefined,(env as unknown as {AI?:AiBinding}).AI);
   if(result){console.info("sec fundamentals",result);const copy=await archive.finish();if(copy)console.info("raw copies",copy);await pruneRaw(raw,"sec-frames",now);}
  }catch(error){console.error("sec fundamentals failed",error instanceof Error?error.message:"Unknown error");}
  // A few SEC industry codes per run, skipped on the run that published a new session (it already made many requests).
  // Rewrite the published rows at most once an hour while codes are still arriving.
  if(refreshed?.status!=="published"&&secAssociationsEnabled(env))try{const result=await refreshIndustries(env,env.LISTINGS,now,{budget:8,attach:now.getUTCMinutes()<15});if(result?.added||result?.attached)console.info("sec industries",result);}catch(error){console.error("sec industries failed",error instanceof Error?error.message:"Unknown error");}
  // Keep the historical anchor scan off the interactive request path and off
  // the runs doing the main catalog, momentum or small-stock history downloads.
  if(refreshed?.status!=="published"&&!builtMomentum&&!builtCheap)try{
   const result=await buildScreenerTrends(env,env.LISTINGS,now);if(result)console.info("screener trends",result);
  }catch(error){console.error("screener trends failed",error instanceof Error?error.message:"Unknown error");}
  refreshOk=true;
 }finally{await recordListingsStatus(env.LISTINGS,now,refreshOk);}},
 async fetch(request:Request,env:Bindings){
  const url=new URL(request.url);
  if(url.pathname==="/refresh"&&request.method==="POST"){
   if(!authorized(request,env.MARKET_LISTINGS_REFRESH_TOKEN))return json({status:"unauthorized"},401);
   try{return json(await refresh(env));}catch(error){console.error("market-listings refresh failed",error instanceof Error?error.message:"Unknown error");return json({status:"unavailable"},503);}
  }
  // Owner-triggered: look up SEC industry codes for the next busiest companies (same token as /refresh), used by the deploy workflow.
  if(url.pathname==="/industries/fill"&&request.method==="POST"){
   if(!authorized(request,env.MARKET_LISTINGS_REFRESH_TOKEN))return json({status:"unauthorized"},401);
   if(!secAssociationsEnabled(env))return json({status:"disabled"},409);
   try{const result=await refreshIndustries(env,env.LISTINGS,new Date(),{budget:20,attach:url.searchParams.get("attach")==="1"});return result?json({status:"ok",...result}):json({status:"unavailable"},503);}
   catch(error){return json({status:"failed",reason:error instanceof Error?error.message.slice(0,160):"Unknown error"},500);}
  }
  // Owner-triggered rebuild of today's momentum list (same token as /refresh), used by the deploy workflow.
  if(url.pathname==="/momentum/rebuild"&&request.method==="POST"){
   if(!authorized(request,env.MARKET_LISTINGS_REFRESH_TOKEN))return json({status:"unauthorized"},401);
   try{const result=await buildMomentum(env,env.LISTINGS,new Date(),fetch,true);const file=await readMomentum(env.LISTINGS);
    const earnings=file?await refreshEarnings(env,env.LISTINGS,file.rows.map(r=>r.symbol),new Date(),fetch,300).catch(()=>null):null;
    return json({status:result?"built":"unavailable",...result,qualitySource:file?.qualitySource??null,qualityError:file?.qualityError??null,profitable:file?.rows.filter(r=>r.quality.profitable===true).length??0,loss:file?.rows.filter(r=>r.quality.profitable===false).length??0,unknown:file?.rows.filter(r=>r.quality.profitable===null).length??0,market:file?.market??null,earnings});}
   catch(error){return json({status:"failed",reason:error instanceof Error?error.message.slice(0,160):"Unknown error"},500);}
  }
  if(url.pathname!=="/listings"||request.method!=="GET")return json({status:"not found"},404);
  if(!authorized(request,env.MARKET_LISTINGS_HEALTH_TOKEN))return json({status:"unauthorized"},401);
  try{const result=(isPhase(url.searchParams.get("mode"))?await readExtended(env.LISTINGS,url.searchParams):await readSnapshot(env.LISTINGS,url.searchParams,secAssociationsEnabled(env),url.searchParams.get("mode")==="history"?await readFundamentals(env.LISTINGS).catch(()=>null):null,url.searchParams.get("mode")==="history"?(await readBeta(env.LISTINGS).catch(()=>null))?.bySymbol??null:null,url.searchParams.get("mode")==="history"?(await readQuality(env.LISTINGS).catch(()=>null))?.byTicker??null:null));return result?json(result):json({status:"unavailable"},503);}
  catch(error){return json({status:"unavailable",reason:error instanceof Error?error.message.slice(0,160):"Unknown error"},503);}
 }
};

// Named entrypoint is reachable exclusively via service binding, not workers.dev.
export class ListingsReader extends WorkerEntrypoint<Bindings>{
 async fetch(request:Request){
  const url=new URL(request.url);
  if(url.pathname==="/alert-snapshot"&&request.method==="GET"){
   const phase=url.searchParams.get("phase"),session=url.searchParams.get("session");
   if(!isSnapshotPhase(phase)||!session)return json({status:"unavailable"},400);
   try{const result=await readAlertSnapshot(this.env.LISTINGS,phase,session);return result?json(result):json({status:"unavailable"},503)}catch{return json({status:"unavailable"},503)}
  }
  if(url.pathname==="/ranked/track"&&request.method==="GET"){try{const track=await readTrack(this.env.LISTINGS);return track?json({status:"ok",track,totals:trackTotals(track),published:await readPublishedRecord(this.env.LISTINGS)}):json({status:"preparing"},503);}catch{return json({status:"unavailable"},503);}}
  if(url.pathname==="/ewom/list"&&request.method==="GET"){
   try{const list=await readEwomList(this.env.LISTINGS);return list?json({status:"ok",...list}):json({status:"preparing"},503);}catch{return json({status:"preparing"},503);}
  }
  if(url.pathname==="/ewom"&&request.method==="GET"){
   const symbol=url.searchParams.get("symbol")??"";
   if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol))return json({status:"unavailable"},400);
   try{const file=await readEwom(this.env.LISTINGS);return file?json({status:"ok",...ewomFor(file,symbol,await readSince(this.env.LISTINGS))}):json({status:"preparing"},503);}catch{return json({status:"preparing"},503);}
  }
  if(url.pathname==="/cheap-stocks"&&request.method==="GET"){try{const file=await readCheapStocks(this.env.LISTINGS);return file?json(file):json({status:"preparing"},503);}catch{return json({status:"preparing"},503);}}
  if(url.pathname==="/phase-changes"&&request.method==="GET"){try{const file=await readPhaseChanges(this.env.LISTINGS);return file?json(file):json({status:"preparing"},503);}catch{return json({status:"preparing"},503);}}
  if(url.pathname==="/strong-set"&&request.method==="GET"){try{const file=await readStrongSet(this.env.LISTINGS);return file?json(file):json({status:"preparing"},503);}catch{return json({status:"preparing"},503);}}
  if(url.pathname==="/strong-but-down"&&request.method==="GET"){try{const file=await readStrongButDown(this.env.LISTINGS);return file?json(file):json({status:"preparing"},503);}catch{return json({status:"preparing"},503);}}
  if(url.pathname==="/strong-rising"&&request.method==="GET"){try{const file=await readStrongRising(this.env.LISTINGS);return file?json(file):json({status:"preparing"},503);}catch{return json({status:"preparing"},503);}}
  if(url.pathname==="/momentum"&&request.method==="GET"){try{const result=await readMomentum(this.env.LISTINGS);if(!result)return json({status:"preparing"},503);const earnings=await readEarnings(this.env.LISTINGS);
   return json(earnings?{...result,earningsSource:"Estimated from each company's past earnings releases (SEC 8-K item 2.02), checked weekly",rows:result.rows.map(r=>({...r,earnings:earnings.bySymbol[r.symbol]??null}))}:result);}catch{return json({status:"preparing"},503);}}
  if(url.pathname!=="/listings"||request.method!=="GET")return json({status:"not found"},404);
  try{
   const p=url.searchParams,history=p.get("mode")==="history",fundamentals=(history||p.get("mode")==="portfolio-evidence")?await readFundamentals(this.env.LISTINGS).catch(()=>null):null,betaFile=history?await readBeta(this.env.LISTINGS).catch(()=>null):null,betas=betaFile?.bySymbol??null,qualityFile=history?await readQuality(this.env.LISTINGS).catch(()=>null):null;
   const load=async()=>isPhase(p.get("mode"))?await readExtended(this.env.LISTINGS,p):await readSnapshot(this.env.LISTINGS,p,secAssociationsEnabled(this.env),fundamentals,betas,qualityFile?.byTicker??null);
   // The home page map asks for this one screen on every cold server copy and it takes about a second: save it once, shared through R2.
   const mapScreen=history&&p.get("list")==="large-cap"&&p.get("view")==="valuation"&&!p.get("q")&&(p.get("page")??"1")==="1"&&!p.has("f")&&!p.has("sort");
   const result=mapScreen?await listFromStore(this.env.LISTINGS,"screens/large-cap-valuation-v1.json",[p.toString(),(await readHead(this.env.LISTINGS).catch(()=>null))?.etag,fundamentals?.fetchedAt,betaFile?.generatedAt,qualityFile?.fetchedAt,secAssociationsEnabled(this.env)].join("|"),load,d=>!!d):await load();
   return result?json(result):json({status:"preparing"},503);}
  catch{return json({status:"preparing"},503);}
 }
}
export default worker;
