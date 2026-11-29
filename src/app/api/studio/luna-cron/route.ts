import {cronAuthorized} from '@/lib/studio/daily-report-server';
import {contributeLuna} from '@/lib/studio/luna-server';
import {getResearchNews} from '@/lib/studio/daily-research.server';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
export async function GET(request:Request){
 const headers={'Cache-Control':'no-store'};
 if(!cronAuthorized(request.headers.get('authorization')))return Response.json({status:'unauthorized'},{status:401,headers});
 const result=await contributeLuna(getResearchNews,'automatic');
 return Response.json({status:result.status,dayUsed:result.dayUsed,monthUsed:result.monthUsed},{status:result.status==='unavailable'?503:200,headers});
}
