import {readPortfolioSnowflake} from "@/lib/market/listing-snapshot.server";
import {lastCompletedSipSession} from "@/lib/studio/market-session";
import {enrichSnowflakeAnnual} from "@/lib/portfolio-growth.server";
import {portfolioRequest,portfolioReply} from "@/lib/portfolio-request.server";

export const dynamic="force-dynamic";

export async function POST(request:Request){
 try{
  const input=await portfolioRequest(request);
  if(input instanceof Response)return input;
  const evidence=await readPortfolioSnowflake(input);
  if(!evidence||evidence.session!==lastCompletedSipSession(new Date()))return portfolioReply({status:"unavailable"},503);
  const {annualPriority:_,...result}=await enrichSnowflakeAnnual(evidence,input);void _;
  return portfolioReply({status:"ok",evidence:result});
 }catch{return portfolioReply({status:"unavailable"},503);}
}
