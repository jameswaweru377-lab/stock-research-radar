import {accessCookie,ownerFor,privateEnabled} from '../../../../../lib/private-session';
import {getSecIpos} from '../../../../../lib/sec/ipo-filings.server';

export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'};
const failure=(status:number)=>Response.json({status:'unavailable'},{status,headers});
/** Priced IPOs from SEC final prospectuses, for the owner's calendar. */
export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get('sec-fetch-site'),origin=request.headers.get('origin');
 if(!privateEnabled()||(site!==null&&!['same-origin','none'].includes(site))||(origin!==null&&origin!==url.origin))return failure(403);
 if([...url.searchParams].length)return failure(400);
 try{
  const token=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(accessCookie+'='))?.slice(accessCookie.length+1);
  if(!await ownerFor(token))return failure(401);
  return Response.json(await getSecIpos(),{headers});
 }catch{return failure(503)}
}
