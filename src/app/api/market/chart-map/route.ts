import {accessCookie,ownerFor,privateEnabled} from "@/lib/private-session";
import {getChartMap} from "@/lib/market/chart-map.server";
import {mapInterval} from "@/lib/market/chart-map";
import {validCryptoPair} from "@/lib/market/crypto-market";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const unavailable=(status:number)=>Response.json({status:"unavailable"},{status,headers});
export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return unavailable(403);
 const tokens=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 try{
  if(tokens.length!==1||!await ownerFor(tokens[0].slice(accessCookie.length+1)))return unavailable(401);
  const symbol=url.searchParams.get("symbol")??"",interval=url.searchParams.get("interval")??"",adjustment=url.searchParams.get("adjustment")??"split";
  if((!validCryptoPair(symbol)&&!(/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)))||!mapInterval(interval)||!["raw","split"].includes(adjustment))return unavailable(400);
  return Response.json(await getChartMap(symbol,interval,adjustment),{headers});
 }catch{return unavailable(503);}
}
