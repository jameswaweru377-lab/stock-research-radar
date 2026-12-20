import {readPortfolioSnowflake} from "@/lib/market/listing-snapshot.server";
import {lastCompletedSipSession} from "@/lib/studio/market-session";
import {enrichSnowflakeGrowth} from "@/lib/portfolio-growth.server";
import {portfolioRequest,portfolioReply} from "@/lib/portfolio-request.server";

export const dynamic="force-dynamic";

export async function POST(request:Request){
 try{
  const input=await portfolioRequest(request);
  if(input instanceof Response)return input;
  const evidence=await readPortfolioSnowflake(input);
  if(!evidence||evidence.session!==lastCompletedSipSession(new Date()))return portfolioReply({status:"unavailable"},503);
  return portfolioReply({status:"ok",evidence:await enrichSnowflakeGrowth(evidence,input)});
 }catch{return portfolioReply({status:"unavailable"},503);}
}
