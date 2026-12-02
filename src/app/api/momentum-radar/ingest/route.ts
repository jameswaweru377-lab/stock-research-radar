import { timingSafeEqual } from "node:crypto";
import { getAlpacaMarketMovers, type MomentumMarketCandidate } from "@/lib/market/alpaca-movers";
import { getAlpacaHistoricalMomentumSessions, getAlpacaRecentMomentumBars } from "@/lib/market/alpaca-momentum-data.server";
import { computeMomentumBaseline } from "@/lib/market/momentum-baseline";
import { runMomentumAssessmentBatch } from "@/lib/market/momentum-scan.server";
import { recordMomentumScannerRun } from "@/lib/market/momentum-store.server";
import { marketSessionDate, marketSessionOpen, marketSessionStartTimestamp } from "@/lib/studio/market-session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
const headers = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" };

function authorized(request:Request):boolean{
 const expected=process.env.RADAR_MOMENTUM_INGEST_TOKEN;
 const header=request.headers.get("authorization")??"";
 const match=/^Bearer ([A-Za-z0-9_-]{40,160})$/.exec(header);
 if(!expected||!match)return false;
 const provided=Buffer.from(match[1]);
 const configured=Buffer.from(expected);
 return provided.length===configured.length&&timingSafeEqual(provided,configured);
}
function unavailable(reason:string,status=503){
 return Response.json({status:"unavailable",reason},{status,headers});
}
function minuteBucket(now:Date,sessionStart:string):number{
 const elapsed=Math.floor((now.valueOf()-Date.parse(sessionStart))/60_000);
 return Math.max(0,Math.min(389,Math.floor(elapsed/5)*5));
}

export async function POST(request:Request){
 if(request.headers.get("content-length")&&Number(request.headers.get("content-length"))>1024)return unavailable("Invalid ingestion request.",400);
 if(!authorized(request))return unavailable("Momentum ingestion authorization failed.",401);
 const started=Date.now();
 const now=new Date();
 if(!marketSessionOpen(now))return Response.json({status:"skipped",reason:"The US regular session is closed."},{status:200,headers});
 const sessionDate=marketSessionDate(now);
 const sessionStart=sessionDate?marketSessionStartTimestamp(sessionDate):null;
 if(!sessionDate||!sessionStart)return unavailable("The current US exchange session could not be determined.");
 let market;
 try{market=await getAlpacaMarketMovers(now);}catch{return unavailable("The verified IEX market scan could not be loaded.");}
 if(market.status!=="ok"){
  const saved=await recordMomentumScannerRun({
   status:"unavailable",feed:"IEX",universeCount:market.coverage.eligibleCommonStocks,
   freshPriceCount:market.coverage.freshTrades+market.coverage.freshMinuteBars,
   candidateCount:0,freshBarsCount:0,baselineReadyCount:0,assessedCount:0,skippedCount:0,
   detectedCount:0,storedCount:0,lastRunAt:new Date().toISOString(),reason:market.reason??"IEX market scan unavailable.",
  });
  return unavailable(saved?market.reason??"IEX market scan unavailable.":"IEX market scan and scanner-status storage are unavailable.");
 }
 const candidates=market.momentumCandidates.filter((candidate:MomentumMarketCandidate)=>
  Number.isSafeInteger(candidate.sessionCumulativeVolume)&&candidate.sessionCumulativeVolume>0&&
  typeof candidate.sessionCumulativeTypicalDollarVolume==="number"&&Number.isFinite(candidate.sessionCumulativeTypicalDollarVolume)&&candidate.sessionCumulativeTypicalDollarVolume>0
 );
 if(!candidates.length)return unavailable("No fresh IEX candidates had complete session volume and VWAP data.");
 const symbols=candidates.map(candidate=>candidate.symbol);
 const [historical,recent]=await Promise.all([
  getAlpacaHistoricalMomentumSessions(symbols,sessionDate),
  getAlpacaRecentMomentumBars(symbols,sessionStart,now),
 ]);
 if(historical.status!=="ok"||recent.status!=="ok"){
  const reason=historical.status!=="ok"?historical.reason:recent.reason;
  await recordMomentumScannerRun({
   status:"unavailable",feed:"IEX",universeCount:market.coverage.eligibleCommonStocks,
   freshPriceCount:market.coverage.freshTrades+market.coverage.freshMinuteBars,
   candidateCount:candidates.length,freshBarsCount:0,baselineReadyCount:0,assessedCount:0,skippedCount:candidates.length,
   detectedCount:0,storedCount:0,lastRunAt:new Date().toISOString(),reason:reason??"Historical IEX ingestion unavailable.",
  });
  return unavailable(reason??"Historical IEX ingestion unavailable.");
 }
 const baselineMinute=minuteBucket(now,sessionStart);
 let baselineReadyCount=0;
 let freshBarsCount=0;
 const observations=[];
 for(const candidate of candidates){
  const history=historical.historyBySymbol[candidate.symbol]??[];
  const daily=historical.dailyBarsBySymbol[candidate.symbol]??[];
  const baseline=computeMomentumBaseline(sessionDate,baselineMinute,history,daily,{lookbackSessions:5,minimumSamples:5});
  if(baseline.status==="ok")baselineReadyCount++;
  const sessionBars=recent.barsBySymbol[candidate.symbol]??[];
  if(sessionBars.length>=6)freshBarsCount++;
  observations.push({
   symbol:candidate.symbol,sessionStartTimestamp:sessionStart,sessionBars,baseline,
   sessionCumulativeVolume:candidate.sessionCumulativeVolume,
   sessionCumulativeTypicalDollarVolume:candidate.sessionCumulativeTypicalDollarVolume!,
   spreadBps:candidate.spreadBps,maxBarAgeSeconds:120,
  });
 }
 const result=await runMomentumAssessmentBatch(observations);
 const lastRunAt=new Date().toISOString();
 const scannerSaved=await recordMomentumScannerRun({
  status:result.status==="unavailable"||result.storageFailedBatches>0?"unavailable":"live",
  feed:"IEX",universeCount:market.coverage.eligibleCommonStocks,
  freshPriceCount:market.coverage.freshTrades+market.coverage.freshMinuteBars,
  candidateCount:candidates.length,freshBarsCount,baselineReadyCount,
  assessedCount:result.assessed,skippedCount:result.skipped,
  detectedCount:result.detected,storedCount:result.stored,lastRunAt,
  reason:result.storageFailedBatches>0?"Some signal batches could not be persisted.":baselineReadyCount===0?"No candidate had five complete prior IEX sessions for a same-time-of-day baseline.":null,
 });
 if(!scannerSaved)return unavailable("Momentum signals were assessed, but scanner health could not be persisted.");
 return Response.json({
  status:result.status==="unavailable"?"unavailable":"completed",feed:"IEX",
  sessionDate,universeCount:market.coverage.eligibleCommonStocks,
  freshPriceCount:market.coverage.freshTrades+market.coverage.freshMinuteBars,
  candidateCount:candidates.length,freshBarsCount,baselineReadyCount,
  assessed:result.assessed,skipped:result.skipped,detected:result.detected,
  stored:result.stored,newEvents:result.newEvents.length,
  historicalBars:historical.returnedBars,historicalPages:historical.pages,
  recentBars:recent.returnedBars,recentPages:recent.pages,
  lastRunAt,durationMs:Date.now()-started,
 },{status:result.status==="unavailable"?503:200,headers});
}
