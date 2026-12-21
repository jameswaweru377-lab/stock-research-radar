import {marketReadOriginAllowed,uniqueRequestCookie} from "@/lib/market/request-guards";
import {marketApiFailure} from "../../../../lib/market/api-error";
import {accessCookie,ownerFor,privateEnabled} from "@/lib/private-session";
import {ChartHistoryError,getChartHistoryPage} from "@/lib/market/chart-history-page.server";
import {historyPageBounds} from "@/lib/market/chart-history-page";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const unavailable=(reason:string,status:number)=>Response.json({status:"unavailable",reason,bars:[]},{status,headers});
export async function GET(request:Request){
 const url=new URL(request.url);
 if(!privateEnabled()||!marketReadOriginAllowed(request,url))return unavailable("Chart access is not authorized.",403);
 const token=uniqueRequestCookie(request,accessCookie);
 try{
  if(token===null||!await ownerFor(token))return unavailable("Sign in to view the private chart.",401);
  const symbol=url.searchParams.get("symbol")??"",interval=url.searchParams.get("interval")??"1m",adjustment=url.searchParams.get("adjustment")??"split",raw=url.searchParams.get("before")??"";
  if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)||!["raw","split"].includes(adjustment)||!historyPageBounds(symbol,interval,raw))return unavailable("Invalid symbol, history interval or cursor.",400);
  return Response.json(await getChartHistoryPage(symbol,interval,adjustment,new Date(raw).toISOString()),{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("CHART_HISTORY_UNAVAILABLE",error),bars:[]},{status:error instanceof ChartHistoryError?error.status:503,headers});}
}
