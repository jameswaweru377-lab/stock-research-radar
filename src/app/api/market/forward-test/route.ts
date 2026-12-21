import {timingSafeEqual} from "node:crypto";
import {marketApiFailure} from "../../../../lib/market/api-error";
import {accessCookie,ownerFor,privateEnabled} from "@/lib/private-session";
import {archiveBucket} from "../../../../lib/studio/score-archive-r2";
import {signalBook} from "../../../../lib/market/forward-signals";
import {appendBars,buildReport,pendingOrders,withLive} from "../../../../lib/market/forward-test";
import {fetchDaily,fetchIntraday,readState,runStep} from "../../../../lib/market/forward-test-server";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=120;
const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const unavailable=(reason:string,status:number)=>Response.json({status:"unavailable",reason},{status,headers});
async function isOwner(request:Request){
 const site=request.headers.get("sec-fetch-site");
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none"))return false;
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
 return Boolean(token&&await ownerFor(token));
}
/** The daily job proves itself with the report token; the owner can also start or refresh by hand. */
function isDailyJob(request:Request){
 const want=process.env.RADAR_STUDIO_REPORT_TOKEN??"",got=(request.headers.get("authorization")??"").replace(/^Bearer /,"");
 return /^[a-f0-9]{64}$/.test(want)&&got.length===want.length&&timingSafeEqual(Buffer.from(got),Buffer.from(want));
}
/** Owner only. Returns results only, never prices. */
export async function GET(request:Request){
 try{
  if(!await isOwner(request))return unavailable("Sign in with the research owner account to see the live paper test.",401);
  const bucket=archiveBucket();
  if(!bucket)return unavailable("The paper-test store is not reachable.",503);
  const state=await readState(bucket);
  if(!state)return Response.json({status:"not-started"},{headers});
  // ?live=1 adds today's unfinished day (prices 15 minutes old) and the orders waiting for the next open. Nothing is saved.
  if(!new URL(request.url).searchParams.has("live"))return Response.json({status:"ok",report:buildReport(state)},{headers});
  let today=null,liveError:string|null=null;
  try{
   today=await fetchIntraday();
   // Today's live bar must be on the saved basis, including a split effective today. Only the factor is kept, in memory.
   const probe=structuredClone(state);
   appendBars(probe,await fetchDaily(Object.values(state.bars).map(b=>b.at(-1)![0]).sort()[0]),new Date().toISOString().slice(0,10));
   state.basis=probe.basis;
  }catch(error){today=null;liveError=error instanceof Error?error.message:"Live prices unavailable.";}
  return Response.json({status:"ok",report:buildReport(today?withLive(state,today.bars):state),orders:pendingOrders(state),signals:signalBook(state,today?.bars),live:{asOf:new Date().toISOString(),date:today?.date??null,delayMinutes:15,error:liveError}},{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("FORWARD_TEST_UNAVAILABLE",error)},{status:500,headers});}
}
export async function POST(request:Request){
 try{
  if(!isDailyJob(request)&&!await isOwner(request))return unavailable("Not authorized.",401);
  const bucket=archiveBucket();
  if(!bucket)return unavailable("The paper-test store is not reachable.",503);
  return Response.json({status:"ok",result:await runStep(bucket,fetchDaily)},{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("FORWARD_TEST_STEP_FAILED",error)},{status:500,headers});}
}
