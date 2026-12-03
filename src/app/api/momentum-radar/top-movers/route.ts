import { accessCookie, ownerFor, privateEnabled } from "../../../../lib/private-session";
import { getTopMoverPaperFeed } from "../../../../lib/market/alpaca-paper-momentum.server";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=20;
const headers={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","X-Content-Type-Options":"nosniff"};
const failure=(status:number,reason:string)=>Response.json({status:"unavailable",rows:[],reason,refreshAfterSeconds:30},{status,headers});
export async function GET(request:Request){
  const url=new URL(request.url),origin=request.headers.get("origin"),site=request.headers.get("sec-fetch-site");
  if(url.search||!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return failure(403,"Paper Momentum Radar request is not authorized.");
  try{
    const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
    const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
    if(!token||!await ownerFor(token))return failure(401,"Sign in to view the private paper monitor.");
    const result=await getTopMoverPaperFeed();
    return Response.json(result,{status:result.status==="unavailable"?503:200,headers});
  }catch{return failure(503,"The paper momentum data source is temporarily unavailable.");}
}
