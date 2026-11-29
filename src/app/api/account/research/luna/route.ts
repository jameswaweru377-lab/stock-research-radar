import {accessCookie,ownerFor,privateEnabled} from '../../../../../lib/private-session';
import {contributeLuna,lunaEnabled,readLuna} from '../../../../../lib/studio/luna-server';
import {getResearchNews} from '../../../../../lib/studio/daily-research.server';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function GET(request:Request){
 if(!privateEnabled()||request.headers.get('sec-fetch-site')==='cross-site'||new URL(request.url).search)return Response.json({status:'unavailable'},{status:403,headers});
 try{
 const token=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(accessCookie+'='))?.slice(accessCookie.length+1);
 if(!await ownerFor(token))return Response.json({status:'unavailable'},{status:401,headers});
 return Response.json(await readLuna(),{headers});
 }catch{return Response.json({status:'unavailable'},{status:503,headers})}
}
export async function POST(request:Request){
 const url=new URL(request.url);
 if(!privateEnabled()||request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')!==url.origin||url.search||request.headers.get('x-radar-luna-mode')!=='manual')return Response.json({status:'unavailable'},{status:403,headers});
 try{
 const token=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(accessCookie+'='))?.slice(accessCookie.length+1);
 if(!await ownerFor(token))return Response.json({status:'unavailable'},{status:401,headers});
 if(!lunaEnabled())return Response.json({status:'disabled',reports:[],dayUsed:0,monthUsed:0},{headers});
 return Response.json(await contributeLuna(getResearchNews),{headers});
 }catch{return Response.json({status:'unavailable'},{status:503,headers})}
}
