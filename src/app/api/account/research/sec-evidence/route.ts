import {accessCookie,ownerFor,privateEnabled} from "../../../../../lib/private-session";
import {ownerSecResearch,validArchivePart,validSecResearchSymbol} from "../../../../../lib/sec/owner-research-server";
import {validSecResearchGroup} from "../../../../../lib/sec/owner-research-types";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=60;
const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const fail=(status:number)=>Response.json({status:"unavailable"},{status,headers});
export async function GET(request:Request){
 const url=new URL(request.url),symbol=url.searchParams.get("symbol"),group=url.searchParams.get("group"),part=url.searchParams.get("part");
 const site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 if(!privateEnabled()||(site!==null&&!['same-origin','none'].includes(site))||(origin!==null&&origin!==url.origin))return fail(403);
 if(!validSecResearchSymbol(symbol)||!validSecResearchGroup(group)||[...url.searchParams].length!==(group==="archive"?3:2)||(group==="archive"?!validArchivePart(part):part!==null))return fail(400);
 try{
  const token=request.headers.get("cookie")?.split(";").map(v=>v.trim()).find(v=>v.startsWith(accessCookie+"="))?.slice(accessCookie.length+1);
  if(!await ownerFor(token))return fail(401);
  return Response.json(await ownerSecResearch(symbol,group,part??undefined),{headers});
 }catch{return fail(503);}
}
