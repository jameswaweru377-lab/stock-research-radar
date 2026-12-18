import {timingSafeEqual} from "node:crypto";
import {marketApiFailure} from "../../../../lib/market/api-error";
import {accessCookie,ownerFor,privateEnabled} from "@/lib/private-session";
import {archiveBucket} from "../../../../lib/studio/score-archive-r2";
import {getAlpacaMarketMovers} from "../../../../lib/market/alpaca-movers";
import {moversReport} from "../../../../lib/market/forward-movers";
import {readMovers,runMovers} from "../../../../lib/market/forward-movers-server";
import {fetchDaily,fetchIntraday} from "../../../../lib/market/forward-test-server";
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
function isDailyJob(request:Request){
 const want=process.env.RADAR_STUDIO_REPORT_TOKEN??"",got=(request.headers.get("authorization")??"").replace(/^Bearer /,"");
 return /^[a-f0-9]{64}$/.test(want)&&got.length===want.length&&timingSafeEqual(Buffer.from(got),Buffer.from(want));
}
/** Owner only. Results only: the day's picks, their six strategies, and live value from prices 15 minutes old. */
export async function GET(request:Request){
 try{
  if(!await isOwner(request))return unavailable("Sign in with the research owner account to see the movers test.",401);
  const bucket=archiveBucket();
  if(!bucket)return unavailable("The paper-test store is not reachable.",503);
  const state=await readMovers(bucket),symbols=Object.keys(state.bars);
  let live=null,liveError:string|null=null;
  if(symbols.length)try{live=await fetchIntraday(new Date(),symbols);}catch(error){liveError=error instanceof Error?error.message:"Live prices unavailable.";}
  return Response.json({status:"ok",report:moversReport(state,live?.bars),live:{asOf:new Date().toISOString(),date:live?.date??null,delayMinutes:15,error:liveError}},{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("FORWARD_MOVERS_UNAVAILABLE",error)},{status:500,headers});}
}
/** `?pick=1` also picks today's two biggest movers; without it the call only starts and updates the stocks already picked. */
export async function POST(request:Request){
 try{
  if(!isDailyJob(request)&&!await isOwner(request))return unavailable("Not authorized.",401);
  const bucket=archiveBucket();
  if(!bucket)return unavailable("The paper-test store is not reachable.",503);
  let rank;
  if(new URL(request.url).searchParams.has("pick")){
   const movers=await getAlpacaMarketMovers();
   if(movers.status!=="ok")return unavailable("Today's market movers are not available right now.",503);
   rank=[...movers.gainers,...movers.losers];
  }
  return Response.json({status:"ok",result:await runMovers(bucket,fetchDaily,new Date(),rank)},{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("FORWARD_MOVERS_STEP_FAILED",error)},{status:500,headers});}
}
