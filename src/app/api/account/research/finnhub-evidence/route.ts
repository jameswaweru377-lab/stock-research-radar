import {accessCookie,ownerFor,privateEnabled} from '../../../../../lib/private-session';
import {researchSymbols} from '../../../../../lib/data/seed';
import {getActiveCandidate} from '../../../../../lib/studio/daily-research.server';
import {finnhubEvidenceEnabled,ownerFinnhubEvidence} from '../../../../../lib/studio/finnhub-evidence-server';
import {isFinnhubGroup,validFinnhubSymbol} from '../../../../../lib/studio/finnhub-evidence';

export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'};
const failure=(status:number)=>Response.json({status:'unavailable'},{status,headers});
export async function GET(request:Request){
 const url=new URL(request.url),symbol=url.searchParams.get('symbol'),group=url.searchParams.get('group');
 const site=request.headers.get('sec-fetch-site'),origin=request.headers.get('origin');
 if(!privateEnabled()||(site!==null&&!['same-origin','none'].includes(site))||(origin!==null&&origin!==url.origin))return failure(403);
 if([...url.searchParams].length!==2||!validFinnhubSymbol(symbol)||!isFinnhubGroup(group))return failure(400);
 try{
  const token=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(accessCookie+'='))?.slice(accessCookie.length+1);
  if(!await ownerFor(token))return failure(401);
  if(!finnhubEvidenceEnabled())return Response.json({symbol,group,evidence:await ownerFinnhubEvidence(symbol,group)},{headers});
  if(!researchSymbols.some(s=>s===symbol)&&!await getActiveCandidate(symbol))return failure(404);
  return Response.json({symbol,group,evidence:await ownerFinnhubEvidence(symbol,group)},{headers});
 }catch{return failure(503)}
}
