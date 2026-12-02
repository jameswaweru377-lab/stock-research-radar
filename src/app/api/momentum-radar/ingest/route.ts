import { timingSafeEqual } from "node:crypto";
import { runLiveMomentumIngestion } from "../../../../lib/market/momentum-ingestion.server";
import { marketSessionOpen } from "../../../../lib/studio/market-session";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=60;
const headers={"Cache-Control":"no-store","Pragma":"no-cache","X-Content-Type-Options":"nosniff"};
function authorized(request:Request):boolean{
  const expected=process.env.RADAR_STUDIO_REPORT_TOKEN??process.env.CLOUDFLARE_RADAR_STUDIO_REPORT_TOKEN;
  const supplied=request.headers.get("authorization")?.replace(/^Bearer\s+/i,"")??"";
  if(!expected||!/^[a-f0-9]{64}$/i.test(expected)||!/^[a-f0-9]{64}$/i.test(supplied))return false;
  const a=Buffer.from(expected,"hex"),b=Buffer.from(supplied,"hex");
  return a.length===b.length&&timingSafeEqual(a,b);
}
/** Server-to-server ingestion trigger. It is never callable from an owner browser session. */
export async function POST(request:Request){
  const url=new URL(request.url);
  if(url.search||request.headers.get("origin")||!authorized(request)){
    return Response.json({status:"unavailable",reason:"Momentum ingestion is not authorized."},{status:401,headers});
  }
  const contentType=request.headers.get("content-type")??"";
  const length=Number(request.headers.get("content-length")??"0");
  if(!contentType.toLowerCase().startsWith("application/json")||!Number.isFinite(length)||length>1024){
    return Response.json({status:"unavailable",reason:"Invalid ingestion request."},{status:400,headers});
  }
  if(!marketSessionOpen(new Date())){
    return Response.json({status:"skipped",reason:"US regular session is closed."},{status:200,headers});
  }
  try{
    const result=await runLiveMomentumIngestion();
    return Response.json(result,{status:result.status==="unavailable"?503:200,headers});
  }catch{
    return Response.json({status:"unavailable",reason:"Live Momentum Radar ingestion failed."},{status:503,headers});
  }
}
