import { accessCookie, ownerFor, privateEnabled } from "@/lib/private-session";
import { actualInvestmentConfigStatus, ActualInvestmentError, readActualInvestment } from "@/lib/actual-investment";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"}});
export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return json({status:"unauthorized"},403);
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
 let owner;
 try{owner=await ownerFor(token);}catch{return json({status:"authentication_unavailable"},503);}
 if(!owner)return json({status:"unauthenticated"},401);
 const checks=actualInvestmentConfigStatus();
 if(!checks.enabled||!checks.sheetIdConfigured||!checks.googleClientIdConfigured||!checks.googleClientSecretConfigured||!checks.googleRefreshTokenConfigured){
  return json({status:"not_configured",checks},503);
 }
 try{
  const source=await readActualInvestment();
  return json({status:"ok",checks,summary:{
   retrievedAt:source.overview.retrieved_at_utc,
   quoteAsOf:source.overview.quote_as_of_utc,
   holdingsCount:source.holdings.length,
   transactionsCount:source.transactions.length,
   historyCount:source.history.length
  }});
 }catch(error){
  return json({status:"unavailable",checks,reason:error instanceof ActualInvestmentError?error.stage:"source_unavailable"},503);
 }
}
