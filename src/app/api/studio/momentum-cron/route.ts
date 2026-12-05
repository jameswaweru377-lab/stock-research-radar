import { cronAuthorized } from "../../../../lib/studio/daily-report-server";
import { runMarketMomentumScan } from "../../../../lib/market/momentum-ingestion.server";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=240;
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};

export async function GET(request:Request){
 if(!cronAuthorized(request.headers.get("authorization")))
  return Response.json({status:"unauthorized"},{status:401,headers});
 try{
  const result=await runMarketMomentumScan();
  if("slot" in result&&(result.status==="completed"||result.status==="partial")){
   try{
    const {runDueMomentumOutcomes}=await import("../../../../lib/market/momentum-outcomes.server");
    const {runDueResearchOutcomes}=await import("../../../../lib/market/momentum-research.server");
    await Promise.allSettled([runDueMomentumOutcomes(),runDueResearchOutcomes()]);
   }catch{/* Outcome measurement is independent of the scan result. */}
  }
  return Response.json(result,{status:result.status==="unavailable"?503:200,headers});
 }catch{
  return Response.json({status:"unavailable",reason:"Scheduled Momentum Radar scan failed."},{status:503,headers});
 }
}
