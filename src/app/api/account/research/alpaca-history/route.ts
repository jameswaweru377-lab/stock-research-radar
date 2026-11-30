import { accessCookie, ownerFor, privateEnabled } from '../../../../../lib/private-session';
import { alpacaHistoricalResearchEnabled, getAlpacaHistoricalResearch, parseHistoricalQuery } from '../../../../../lib/market/alpaca-historical-research';
import { researchSymbols } from '../../../../../lib/data/seed';
import { getIssuerScreen } from '../../../../../lib/studio/market-wide-research.server';

export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'};
export async function GET(request:Request){
 const url=new URL(request.url),origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
 const fail=(status:number)=>Response.json({status:'unavailable'},{status,headers});
 if(!privateEnabled()||(site!==null&&site!=='same-origin'&&site!=='none')||(origin&&origin!==url.origin))return fail(403);
 const query=parseHistoricalQuery(url.searchParams);if(!query)return fail(400);
 try{
  const token=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(accessCookie+'='))?.slice(accessCookie.length+1);
  if(!await ownerFor(token))return fail(401);
  if(!alpacaHistoricalResearchEnabled())return Response.json({...query,status:'disabled',reason:'Private historical market research is not enabled.'},{headers});
  // Use only the curated symbols and previously recorded issuer-screen results.
  // Do not run market discovery/financial screening as a side effect of this lookup.
  if(!researchSymbols.some(s=>s===query.symbol)){
   const screen=await getIssuerScreen();
   if(screen.status!=='ok'||!screen.records.some(r=>r.symbol===query.symbol&&(r.status==='verified'||r.status==='incomplete')))return fail(404);
  }
  return Response.json(await getAlpacaHistoricalResearch(query),{headers});
 }catch{return fail(503);}
}
