import {readScoreArchives,scoreValidationResponse} from "@/lib/studio/score-archive-server";
import {archiveBucket,readScoreDays} from "@/lib/studio/score-archive-r2";
import {getStudioSnapshot} from "@/lib/studio/snapshot";
import {getPerformanceBundle} from "@/lib/studio/performance";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=240;
export async function GET(request:Request){
 const rubric=new URL(request.url).searchParams.get("model")==="legacy"?"five-factor-v1":"durable-v2.2";
 const result=await scoreValidationResponse(()=>{const bucket=rubric==="durable-v2.2"?archiveBucket():undefined;return bucket?readScoreDays(bucket):readScoreArchives(undefined,fetch,rubric);},getStudioSnapshot,()=>new Date(),rubric,async(records,snapshot)=>{
  if(rubric!=="durable-v2.2")return {};
  const current=new Set(snapshot.companies.map(c=>c.symbol));
  const symbols=[...new Set([...records].sort((a,b)=>a.session.localeCompare(b.session)).flatMap(a=>a.companies.filter(c=>c.score!==null&&!current.has(c.symbol)).map(c=>c.symbol)))].slice(0,12);
  if(!symbols.length)return {};
  const prices=await getPerformanceBundle([...symbols,"SPY"]);
  const reference=snapshot.market.performance;
  if(prices.SPY?.asOf!==reference.asOf||prices.SPY?.latestClose!==reference.latestClose)return {};
  return Object.fromEntries(symbols.filter(s=>prices[s]).map(s=>[s,prices[s]]));
 });
 return Response.json(result,{headers:{"Cache-Control":"no-store"}});
}
