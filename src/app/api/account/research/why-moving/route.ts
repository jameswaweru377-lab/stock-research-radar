import {accessCookie,ownerFor,privateEnabled} from '../../../../../lib/private-session';
import {answerWhy} from '../../../../../lib/studio/why-moving.server';
import {getNewsEvidence} from '../../../../../lib/studio/news';
import {getSecResearch} from '../../../../../lib/sec/service';
import {GET as chart} from '../../../market/chart/route';
import type {WhyBar,WhyFiling,WhyNews} from '../../../../../lib/studio/why-moving';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const within=<T,>(p:Promise<T>,ms=15000)=>Promise.race([p,new Promise<never>((_,rej)=>setTimeout(()=>rej(Error('timeout')),ms))]);
export async function POST(request:Request){
 const url=new URL(request.url);
 if(!privateEnabled()||request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')!==url.origin||url.search)return Response.json({status:'unavailable'},{status:403,headers});
 try{
  const token=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(accessCookie+'='))?.slice(accessCookie.length+1);
  if(!await ownerFor(token))return Response.json({status:'unavailable'},{status:401,headers});
  const body:unknown=await request.json().catch(()=>null);
  const symbol=body&&typeof body==='object'&&typeof (body as {symbol?:unknown}).symbol==='string'?(body as {symbol:string}).symbol:'';
  if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol))return Response.json({status:'unavailable'},{status:400,headers});
  const bars=async(sym:string):Promise<WhyBar[]>=>{
   const u=new URL('/api/market/chart',url);u.search=new URLSearchParams({symbol:sym,interval:'1m',range:'1d',feed:'auto',adjustment:'split'}).toString();
   const r=await chart(new Request(u,{headers:request.headers}));const d=r.ok?await r.json():null;
   return Array.isArray(d?.bars)?d.bars.slice(-400):[];
  };
  const [own,spy,news,sec]=await Promise.all([
   within(bars(symbol)).catch(()=>[] as WhyBar[]),within(bars('SPY')).catch(()=>[] as WhyBar[]),
   within(getNewsEvidence([symbol])).then(r=>r.status==='ok'?r.items as WhyNews[]:null).catch(()=>null),
   within(getSecResearch(symbol)).then(r=>r.status==='ok'?r.filings as WhyFiling[]:null).catch(()=>null)]);
  return Response.json(await answerWhy({symbol,now:new Date(),bars:own,spyBars:spy,news,filings:sec}),{headers});
 }catch{return Response.json({status:'unavailable'},{status:503,headers});}
}
