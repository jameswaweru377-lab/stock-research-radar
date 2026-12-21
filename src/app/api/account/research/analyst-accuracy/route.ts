import {accessCookie,ownerFor,privateEnabled} from '@/lib/private-session';
import {ownerAnalystAccuracy} from '@/lib/studio/sentisense-server';
import {researchSymbols} from '@/lib/data/seed';
import {getActiveCandidate} from '@/lib/studio/daily-research.server';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function GET(request:Request){
 const url=new URL(request.url),symbol=url.searchParams.get('symbol')??'';
 if(!privateEnabled()||request.headers.get('sec-fetch-site')==='cross-site')return Response.json({status:'unavailable'},{status:403,headers});
 if([...url.searchParams].length!==1||!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol))return Response.json({status:'unavailable'},{status:400,headers});
 try{
 const token=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(accessCookie+'='))?.slice(accessCookie.length+1);
 if(!await ownerFor(token))return Response.json({status:'unavailable'},{status:401,headers});
 if(!researchSymbols.some(s=>s===symbol)&&!await getActiveCandidate(symbol))return Response.json({status:'unavailable'},{status:404,headers});
 const {analysts,retrievedAt}=await ownerAnalystAccuracy(symbol);
 return Response.json({analysts,retrievedAt},{headers});
 }catch{return Response.json({status:'unavailable'},{status:503,headers})}
}
