import {accessCookie,ownerFor,privateEnabled} from '../../../../../../lib/private-session';
import {lunaScorecard} from '../../../../../../lib/studio/luna-scorecard.server';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
/** Owner-only, read-only. It never asks Luna for a new review, so it uses none of Luna's budget. */
export async function GET(request:Request){
 if(!privateEnabled()||request.headers.get('sec-fetch-site')==='cross-site'||new URL(request.url).search)return Response.json({status:'unavailable'},{status:403,headers});
 try{
  const token=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(accessCookie+'='))?.slice(accessCookie.length+1);
  if(!await ownerFor(token))return Response.json({status:'unavailable'},{status:401,headers});
  return Response.json(await lunaScorecard(),{headers});
 }catch{return Response.json({status:'unavailable'},{status:503,headers})}
}
