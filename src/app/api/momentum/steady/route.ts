import {accessCookie,ownerFor,privateEnabled} from "../../../../lib/private-session";
import {getSteadyMovers} from "../../../../lib/market/steady-movers.server";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 const fail=(reason:string,status:number)=>Response.json({status:"unavailable",reason,rows:[]},{status,headers});
 if(url.search||!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return fail("Unauthorized",403);
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 try{
  if(cookies.length!==1||!await ownerFor(cookies[0].slice(accessCookie.length+1)))return fail("Sign in required",401);
  return Response.json(await getSteadyMovers(),{headers});
 }catch{return fail("Momentum data unavailable right now.",503);}
}
