import {marketReadOriginAllowed,uniqueRequestCookie} from "@/lib/market/request-guards";
import {accessCookie,ownerFor,privateEnabled} from "@/lib/private-session";
import {getChartMap} from "@/lib/market/chart-map.server";
import {mapInterval} from "@/lib/market/chart-map";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const unavailable=(status:number)=>Response.json({status:"unavailable"},{status,headers});
export async function GET(request:Request){
 const url=new URL(request.url);
 if(!privateEnabled()||!marketReadOriginAllowed(request,url))return unavailable(403);
 const token=uniqueRequestCookie(request,accessCookie);
 try{
  if(token===null||!await ownerFor(token))return unavailable(401);
  const symbol=url.searchParams.get("symbol")??"",interval=url.searchParams.get("interval")??"",adjustment=url.searchParams.get("adjustment")??"split";
  if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)||!mapInterval(interval)||!["raw","split"].includes(adjustment))return unavailable(400);
  return Response.json(await getChartMap(symbol,interval,adjustment),{headers});
 }catch{return unavailable(503);}
}
