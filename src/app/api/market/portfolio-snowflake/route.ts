import {readPortfolioSnowflake} from "@/lib/market/listing-snapshot.server";
import {applyValueAlternatives} from "@/lib/portfolio-snowflake";
import {lastCompletedSipSession} from "@/lib/studio/market-session";
import {enrichSnowflakeValue} from "@/lib/portfolio-value.server";
import {enrichSnowflakeAnnual} from "@/lib/portfolio-growth.server";
import {portfolioRequest,portfolioReply} from "@/lib/portfolio-request.server";
import {applySnowflakeTwelveMonths,loadSnowflakeTwelveMonths} from "@/lib/portfolio-twelve-months.server";

export const dynamic="force-dynamic";

export async function POST(request:Request){
 try{
  const input=await portfolioRequest(request);
  if(input instanceof Response)return input;
  const evidence=await readPortfolioSnowflake(input);
  if(!evidence||evidence.session!==lastCompletedSipSession(new Date()))return portfolioReply({status:"unavailable"},503);
  const [annual,value,twelve]=await Promise.all([enrichSnowflakeAnnual(evidence,input),enrichSnowflakeValue(evidence),loadSnowflakeTwelveMonths(evidence)]);
  const {annualPriority:_,valueCandidates:__,...result}=annual;void _;void __;
  const reasons={...result.reasons};
  for(const symbol of Object.keys(evidence.valueCandidates??{})){
   const updated={...reasons[symbol]},fallbackReason=value.reasons?.[symbol]?.value;
   if(fallbackReason)updated.value=fallbackReason;
   else if(value.valueFilings?.[symbol])delete updated.value;
   if(Object.keys(updated).length)reasons[symbol]=updated;else delete reasons[symbol];
  }
  if(Object.keys(reasons).length||result.reasons!==undefined)result.reasons=reasons;
  for(const [symbol,filing] of Object.entries(value.valueFilings??{})){
   result.issuers[symbol]={...result.issuers[symbol],value:value.issuers[symbol].value};
   (result.valueFilings??={})[symbol]=filing;
  }
  if(value.valuePeerChecks)result.valuePeerChecks=value.valuePeerChecks;
  return portfolioReply({status:"ok",evidence:applyValueAlternatives(applySnowflakeTwelveMonths(result,twelve))});
 }catch{return portfolioReply({status:"unavailable"},503);}
}
