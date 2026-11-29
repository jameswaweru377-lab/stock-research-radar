import {readScoreArchives,scoreValidationResponse} from "@/lib/studio/score-archive-server";
import {getStudioSnapshot} from "@/lib/studio/snapshot";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=240;
export async function GET(){
 const result=await scoreValidationResponse(readScoreArchives,getStudioSnapshot);
 return Response.json(result,{headers:{"Cache-Control":"no-store"}});
}
