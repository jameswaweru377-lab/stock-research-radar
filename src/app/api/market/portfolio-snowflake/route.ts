import {readPortfolioSnowflake} from "@/lib/market/listing-snapshot.server";
import {lastCompletedSipSession} from "@/lib/studio/market-session";
import {enrichSnowflakeValue} from "@/lib/portfolio-value.server";
import {enrichSnowflakeAnnual} from "@/lib/portfolio-growth.server";
import {portfolioRequest,portfolioReply} from "@/lib/portfolio-request.server";

export const dynamic="force-dynamic";

export async function POST(request:Request){
 try{
  const input=await portfolioRequest(request);
  if(input instanceof Response)return input;
  const evidence=await readPortfolioSnowflake(input);
  if(!evidence||evidence.session!==lastCompletedSipSession(new Date()))return portfolioReply({status:"unavailable"},503);
  const [annual,value]=await Promise.all([enrichSnowflakeAnnual(evidence,input),enrichSnowflakeValue(evidence)]);
  const {annualPriority:_,valueCandidates:__,...result}=annual;void _;void __;
  for(const [symbol,filing] of Object.entries(value.valueFilings??{})){
   result.issuers[symbol]={...result.issuers[symbol],value:value.issuers[symbol].value};
   (result.valueFilings??={})[symbol]=filing;
  }
  return portfolioReply({status:"ok",evidence:result});
 }catch{return portfolioReply({status:"unavailable"},503);}
}
