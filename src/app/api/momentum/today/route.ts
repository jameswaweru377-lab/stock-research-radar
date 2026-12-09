import {unstable_cache} from "next/cache";
import {accessCookie,ownerFor,privateEnabled} from "../../../../lib/private-session";
import {readMomentumLeaders} from "../../../../lib/market/listing-snapshot.server";
import {getAlpacaSnapshots} from "../../../../lib/market/alpaca";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};

/** Today's price for every momentum leader (IEX live in the regular session, delayed SIP otherwise). */
async function load(){
 const file=await readMomentumLeaders();if(!file)return {status:"unavailable" as const,quotes:{}};
 const symbols=file.rows.map(r=>r.symbol),chunks:string[][]=[];for(let i=0;i<symbols.length;i+=30)chunks.push(symbols.slice(i,i+30));
 const quotes:Record<string,{price:number;changePercent:number|null;asOf:string;feed:string|null}>={};
 for(let i=0;i<chunks.length;i+=3){
  const parts=await Promise.all(chunks.slice(i,i+3).map(c=>getAlpacaSnapshots(c).catch(()=>({}))));
  for(const part of parts)for(const [s,q] of Object.entries(part))quotes[s]={price:q.price,changePercent:q.changePercent,asOf:q.asOf,feed:q.feed??null};
 }
 return {status:"ok" as const,session:file.session,quotes};
}
export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 const fail=(reason:string,status:number)=>Response.json({status:"unavailable",reason,quotes:{}},{status,headers});
 if(url.search||!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return fail("Unauthorized",403);
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 try{
  if(cookies.length!==1||!await ownerFor(cookies[0].slice(accessCookie.length+1)))return fail("Sign in required",401);
  const slot=Math.floor(Date.now()/60_000);
  return Response.json(await unstable_cache(load,["momentum-today-v1",String(slot)],{revalidate:60})(),{headers});
 }catch{return fail("Live prices unavailable right now.",503);}
}
