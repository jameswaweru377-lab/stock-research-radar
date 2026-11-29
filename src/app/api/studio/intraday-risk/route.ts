import {getIntradayRisk} from "@/lib/studio/intraday-risk.server";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(request:Request){
 const headers={"Cache-Control":"no-store"};
 if(new URL(request.url).search)return Response.json({error:"Server-selected research cohort only."},{status:400,headers});
 try{return Response.json(await getIntradayRisk(),{headers});}
 catch{return Response.json({error:"Intraday risk check unavailable."},{status:503,headers});}
}
