import {timingSafeEqual} from "node:crypto";
import {marketApiFailure} from "../../../../lib/market/api-error";
import {accessCookie,ownerFor,privateEnabled} from "@/lib/private-session";
import {archiveBucket} from "../../../../lib/studio/score-archive-r2";
import {signalBook} from "../../../../lib/market/forward-signals";
import {buildReport,pendingOrders} from "../../../../lib/market/forward-test";
import {fetchDaily,fetchIntraday,fetchOpeningMinute,readState,runStep} from "../../../../lib/market/forward-test-server";
import {anchorFactor} from "../../../../lib/market/paper-journal";
import {marketSessionOpen,firstSessionOpeningAfter} from "../../../../lib/studio/market-session";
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
  // ?live=1 shows delayed opening evidence separately from completed days. Nothing is saved.
  if(!new URL(request.url).searchParams.has("live"))return Response.json({status:"ok",report:buildReport(state)},{headers});
  const orders=pendingOrders(state),observations:Record<string,string>={};
  let liveError:string|null=null,lastMarket:string|undefined;
  try{
   const now=new Date(),first=firstSessionOpeningAfter(new Date(state.launchedAt));
   const today=marketSessionOpen(now)?await fetchIntraday(now):null;
   if(today&&first&&today.date>=first&&today.date===orders.date){
    const raw=await fetchDaily(Object.values(state.bars).map(b=>b.at(-1)![0]).sort()[0]);
    for(const [s,stamp] of Object.entries(today.observations)){
     if(!lastMarket||stamp>lastMarket)lastMarket=stamp;
     const saved=state.bars[s].at(-1)!,anchors=raw[s]?.filter(x=>x[0]===saved[0]);
     if(anchors?.length!==1||!anchorFactor(saved,anchors[0])||Date.now()-Date.parse(stamp)>18*60000)continue;
     const prior=saved[0]===state.startDate?state.launchedAt:state.received?.[s+"|"+saved[0]];
     if(!prior||firstSessionOpeningAfter(new Date(prior))!==orders.date)continue;
     const opened=today.opened[s];
     if(!opened||!Number.isFinite(Date.parse(stamp))||Date.parse(stamp)+960000>Date.now()||
        Date.parse(opened)<Date.parse(prior)||opened.slice(0,10)!==orders.date)continue;
     observations[s]=opened;
    }
    if(!Object.keys(observations).length)liveError="Stale opening data or unverified price basis.";
   }
  }catch{liveError="Market provider unavailable.";}
  return Response.json({status:"ok",report:buildReport(state),orders,signals:signalBook(state),live:{observations,lastMarket,asOf:liveError?"":new Date().toISOString(),date:!liveError&&Object.keys(observations).length?orders.date:null,delayMinutes:15,error:liveError}},{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("FORWARD_TEST_UNAVAILABLE",error)},{status:500,headers});}
}
export async function POST(request:Request){
 try{
  if(!isDailyJob(request)&&!await isOwner(request))return unavailable("Not authorized.",401);
  const bucket=archiveBucket();
  if(!bucket)return unavailable("The paper-test store is not reachable.",503);
  if((await readState(bucket))?.legacy&&process.env.RADAR_PAPER_JOURNAL_V2!=="enabled")return unavailable("Legacy archive frozen. Owner opt-in required for v2.",409);
  return Response.json({status:"ok",result:await runStep(bucket,fetchDaily,undefined,fetchOpeningMinute)},{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("FORWARD_TEST_STEP_FAILED",error)},{status:500,headers});}
}
