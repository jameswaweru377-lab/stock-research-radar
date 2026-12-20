import {accessCookie,ownerFor,privateEnabled} from '../../../../../lib/private-session';
import {answerWhy} from '../../../../../lib/studio/why-moving.server';
import {getNewsEvidence} from '../../../../../lib/studio/news';
import {ownerFinnhubEvidence} from '../../../../../lib/studio/finnhub-evidence-server';
import {combineCompanyNews} from '../../../../../lib/studio/company-news';
import {readListingDetails} from '../../../../../lib/market/listing-snapshot.server';
import {getOverviewHistory} from '../../../../../lib/market/overview-history.server';
import {analysisWindow,sessionCloses} from '../../../../../lib/studio/why-window';
import {lastCompletedSipSession} from '../../../../../lib/studio/market-session';
import {dailyIndicators} from '../../../../../lib/market/daily-indicators';
import {stockBarDate,stockBarSession} from '../../../../../lib/market/stock-chart-session';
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
  const now=new Date(),period=analysisWindow(now);
  if(!period)return Response.json({status:'unavailable'},{status:503,headers});
  const detail=await within(readListingDetails(symbol),3000).catch(()=>null),listing=detail?.rows[0];
  const names=[{symbol:'SPY',name:'S&P 500 (SPY)'},{symbol:'QQQ',name:'Nasdaq-100 (QQQ)'}];
  if(/semiconductor/i.test(listing?.industry?.description??''))names.push({symbol:'SMH',name:'Semiconductors (SMH)'});
  if(detail?.peerBasis==='industry')for(const peer of (detail.peers??[]).filter(p=>p.symbol!==symbol&&!names.some(b=>b.symbol===p.symbol)).slice(0,2))names.push({symbol:peer.symbol,name:'Industry peer '+peer.symbol});
  const prices=async(sym:string)=>{
   if(period.completed){
    const history=await getOverviewHistory(sym,'daily',period.date);
    return {bars:[] as WhyBar[],...sessionCloses(history.bars,period.date)};
   }
   const u=new URL('/api/market/chart',url);u.search=new URLSearchParams({symbol:sym,interval:'1m',range:'1d',feed:'auto',adjustment:'split'}).toString();
   const r=await chart(new Request(u,{headers:request.headers}));const d=r.ok?await r.json():null;
   // Only the SIP leg before the common delayed boundary; never mix IEX or extended hours into the comparison.
   return {bars:Array.isArray(d?.bars)&&['sip','sip+iex'].includes(d.feed)?(d.bars as WhyBar[]).filter(b=>stockBarDate(b.timestamp)===period.date&&stockBarSession(b.timestamp)==='regular'&&Date.parse(b.timestamp)+60000<=period.window.end):[]};
  };
  const technicalDate=lastCompletedSipSession(now);
  const [own,benchmarks,alpaca,finnhub,sec,technicalHistory]=await Promise.all([
   within(prices(symbol)).catch(()=>({bars:[] as WhyBar[]})),
   Promise.all(names.map(async b=>({...b,...await within(prices(b.symbol)).catch(()=>({bars:[] as WhyBar[]}))}))),
   within(getNewsEvidence([symbol])).catch(()=>null),
   listing?within(ownerFinnhubEvidence(symbol,'news','company-news')).then(rows=>rows[0]??null).catch(()=>null):Promise.resolve(null),
   within(getSecResearch(symbol)).then(r=>r.status==='ok'?r.filings as WhyFiling[]:null).catch(()=>null),
   technicalDate?within(getOverviewHistory(symbol,'daily',technicalDate),10000).catch(()=>null):Promise.resolve(null)]);
  const combined=combineCompanyNews(symbol,alpaca,finnhub,now,listing?.name);
  const news:WhyNews[]|null=alpaca?.status==='ok'||finnhub?.status==='ok'||finnhub?.status==='partial'||finnhub?.status==='empty'?
   combined.items.filter(n=>!n.unconfirmed).map(n=>({headline:n.headline,source:n.publisher,publishedAt:n.publishedAt,symbols:[symbol],url:n.url??undefined})):null;
  const {bars:ownBars,...closes}=own;
  const technicals=technicalHistory?dailyIndicators(technicalHistory.bars):null;
  return Response.json(await answerWhy({symbol,now,bars:ownBars,spyBars:[],window:{...period.window,...closes},benchmarks,news,filings:sec,technicals,technicalAsOf:technicalHistory?.lastDate??null,technicalSource:technicalHistory?.source}),{headers});
 }catch{return Response.json({status:'unavailable'},{status:503,headers});}
}

