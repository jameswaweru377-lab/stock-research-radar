import { getUniverseNews } from "../../../../lib/studio/universe";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=15;

/** Read-only, fixed cohort. No query parameter may expand scope, bypass a cache
 * key, or initiate an expensive full research refresh. */
export async function GET(request:Request){
 const headers={"Cache-Control":"no-store"};
 if(new URL(request.url).search) return Response.json({status:"unavailable",reason:"This endpoint only checks the fixed tracked research universe."},{status:400,headers});
 try{
   return Response.json(await getUniverseNews(),{headers});
 }catch{
   return Response.json({status:"unavailable",source:"Alpaca News",retrievedAt:null,items:[],reason:"The bounded news check could not complete."},{status:503,headers});
 }
}
