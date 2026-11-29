import { cronAuthorized } from "../../../../lib/studio/daily-report-server";
import { runDailyIssuerScreen } from "../../../../lib/studio/market-wide-research.server";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=240;

export async function GET(request:Request){
 const headers={"Cache-Control":"no-store"};
 if(!cronAuthorized(request.headers.get("authorization")))return Response.json({status:"unauthorized"},{status:401,headers});
 try{
  const result=await runDailyIssuerScreen();
  return Response.json(result,{status:result.status==="unavailable"?503:200,headers});
 }catch{return Response.json({status:"unavailable"},{status:503,headers});}
}
