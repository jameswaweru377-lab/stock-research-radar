import {archiveBucket} from "@/lib/studio/score-archive-r2";
import {summarizeBackfill} from "@/lib/studio/score-backfill-audit";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const KEY="research/score-backfill/durable-v2.2-pit/latest.json";
/** Reconstructed history only. Never read by the live audit or its "Not validated" status. */
export async function GET(){
 try{
  const object=await archiveBucket()?.get(KEY);
  if(!object)return Response.json({status:"empty",summary:null},{headers:{"Cache-Control":"no-store"}});
  const summary=summarizeBackfill(JSON.parse(await object.text()));
  return Response.json(summary?{status:"stored",summary}:{status:"unavailable",summary:null},{headers:{"Cache-Control":"no-store"}});
 }catch{return Response.json({status:"unavailable",summary:null},{headers:{"Cache-Control":"no-store"}});}
}
