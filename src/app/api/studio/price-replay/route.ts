import {getStudioSnapshot} from "@/lib/studio/snapshot";
import {priceReplay} from "@/lib/studio/price-replay";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=240;
export async function GET(request:Request){
 const headers={"Cache-Control":"no-store"};
 if(new URL(request.url).search)return Response.json({status:"unavailable",rows:[]},{status:400,headers});
 try{
  const snapshot=await getStudioSnapshot();
  const rows=snapshot.companies.map(c=>priceReplay(c.performance,snapshot.market.performance));
  return Response.json({status:"ok",rows},{headers});
 }catch{return Response.json({status:"unavailable",rows:[]},{status:503,headers});}
}
