import {marketApiFailure} from "../../../../lib/market/api-error";
import {accessCookie,ownerFor,privateEnabled} from "@/lib/private-session";
import {getOverviewHistory,validOverviewSession} from "@/lib/market/overview-history.server";
import {lastCompletedSipSession} from "@/lib/studio/market-session";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const unavailable=(reason:string,status=503)=>Response.json({status:"unavailable",reason,bars:[]},{status,headers});
export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return unavailable("Chart access is not authorized.",403);
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
 try{
  if(!token||!await ownerFor(token))return unavailable("Sign in to view the private chart.",401);
  const symbol=url.searchParams.get("symbol")??"",kind=url.searchParams.get("kind")??"daily",session=url.searchParams.get("session")??lastCompletedSipSession(new Date());
  if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)||(kind!=="daily"&&kind!=="intraday")||!session||!validOverviewSession(session))return unavailable("Invalid symbol, history kind or completed session.",400);
  const history=await getOverviewHistory(symbol,kind,session),days=Number(url.searchParams.get("days"));
  // Small price tiles only need the latest closes, not ten years of bars.
  return Response.json(kind==="daily"&&Number.isInteger(days)&&days>1&&days<=260?{...history,bars:history.bars.slice(-days)}:history,{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("OVERVIEW_HISTORY_UNAVAILABLE",error),bars:[]},{status:503,headers});}
}
