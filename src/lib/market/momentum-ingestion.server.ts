/** Scheduled live Momentum Radar ingestion. Uses the existing free Alpaca IEX feed and Supabase storage. */
import { marketSessionDate, marketSessionOpen } from "../studio/market-session";
import {
  getCachedAlpacaMomentumUniverse,
  getAlpacaHistoricalMomentumBars,
  getAlpacaMomentumSnapshots,
  getAlpacaRecentMomentumBars,
} from "./alpaca-momentum-data.server";
import type { MomentumBar } from "./momentum-engine";
import { computeMomentumBaselineCurve, type HistoricalDailyBar, type HistoricalMomentumSession, type MomentumBaseline } from "./momentum-baseline";
import {
  claimMomentumIngestion,
  finishMomentumIngestion,
  readMomentumBaselines,
  recordMomentumBaselines,
  type MomentumIngestionMetrics,
  type StoredMomentumBaseline,
} from "./momentum-store.server";
import { runMomentumAssessmentBatch, type MomentumCandidateObservation } from "./momentum-scan.server";

const MAX_CANDIDATES = 75;
const MAX_NEW_BASELINES_PER_SCAN = 25;
const BASELINE_LOOKBACK_DAYS = 14;
const emptyMetrics = ():MomentumIngestionMetrics=>({
  universeCount:0,freshSymbols:0,staleSymbols:0,missingSymbols:0,candidateCount:0,
  baselineReady:0,baselinePending:0,assessed:0,detected:0,stored:0,skipped:0,storageFailedBatches:0,
});
export type MomentumIngestionResult = {
  status:"completed"|"partial"|"unavailable"|"skipped";
  sessionDate:string|null;
  metrics:MomentumIngestionMetrics;
  reason:string|null;
};
type Candidate = {symbol:string;rank:number;bars:MomentumBar[]};
type Dependencies = {
  clock?:()=>Date;
  loadUniverse?:typeof getAlpacaCachedMomentumUniverse;
  recentBars?:typeof getAlpacaRecentMomentumBars;
  historicalBars?:typeof getAlpacaHistoricalMomentumBars;
  snapshots?:typeof getAlpacaMomentumSnapshots;
  readBaselines?:typeof readMomentumBaselines;
  recordBaselines?:typeof recordMomentumBaselines;
  claim?:typeof claimMomentumIngestion;
  finish?:typeof finishMomentumIngestion;
  assess?:typeof runMomentumAssessmentBatch;
};
const validBar=(bar:MomentumBar)=>Number.isFinite(Date.parse(bar.timestamp))&&
  [bar.open,bar.high,bar.low,bar.close,bar.volume].every(Number.isFinite)&&bar.open>0&&bar.high>0&&bar.low>0&&bar.close>0&&
  Number.isSafeInteger(bar.volume)&&bar.volume>0&&bar.low<=Math.min(bar.open,bar.close)&&bar.high>=Math.max(bar.open,bar.close)&&bar.low<=bar.high;
function sessionStartTimestamp(sessionDate:string):string{
  const noonUtc=new Date(sessionDate+"T12:00:00.000Z");
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(noonUtc).map(part=>[part.type,part.value]));
  const nyMinutes=Number(parts.hour)*60+Number(parts.minute);
  const utcOffsetMinutes=12*60-nyMinutes;
  return new Date(Date.parse(sessionDate+"T09:30:00.000Z")+utcOffsetMinutes*60_000).toISOString();
}
function dateDaysBefore(sessionDate:string,days:number):string{
  const date=new Date(sessionDate+"T00:00:00.000Z");
  date.setUTCDate(date.getUTCDate()-days);
  return date.toISOString();
}
function sessionBarsForDate(bars:MomentumBar[],sessionDate:string):MomentumBar[]{
  return bars.filter(bar=>{
    const date=marketSessionDate(new Date(bar.timestamp));
    return date===sessionDate&&marketSessionOpen(new Date(bar.timestamp))&&validBar(bar);
  }).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
}
function contiguousTail(bars:MomentumBar[],intervalMinutes:1|5,minBars=6):boolean{
  if(bars.length<minBars)return false;
  const sorted=[...bars].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
  for(let index=sorted.length-minBars+1;index<sorted.length;index++){
    if(Date.parse(sorted[index].timestamp)-Date.parse(sorted[index-1].timestamp)!==intervalMinutes*60_000)return false;
  }
  return true;
}
function chooseCandidates(
  barsBySymbol:Record<string,MomentumBar[]>,sessionDate:string,now:Date,
):Candidate[]{
  const candidates:Candidate[]=[];
  for(const [symbol,raw] of Object.entries(barsBySymbol)){
    const bars=sessionBarsForDate(raw,sessionDate);
    if(bars.length<2)continue;
    const last=bars[bars.length-1],previous=bars[bars.length-2];
    if(Date.parse(last.timestamp)-Date.parse(previous.timestamp)!==300_000)continue;
    const age=(now.valueOf()-Date.parse(last.timestamp))/1000;
    if(age< -30||age>600)continue;
    const return5=last.close/previous.close-1;
    const fifteen=bars.length>=4&&Date.parse(last.timestamp)-Date.parse(bars[bars.length-4].timestamp)===900_000
      ?last.close/bars[bars.length-4].close-1:0;
    const sixty=bars.length>=13&&Date.parse(last.timestamp)-Date.parse(bars[bars.length-13].timestamp)===3_600_000
      ?last.close/bars[bars.length-13].close-1:0;
    const recentVolume=bars.slice(-3).reduce((sum,bar)=>sum+bar.volume,0);
    const rank=Math.abs(return5)*120+Math.abs(fifteen)*45+Math.abs(sixty)*12+Math.log10(1+recentVolume)*0.08;
    if(Number.isFinite(rank))candidates.push({symbol,rank,bars});
  }
  return candidates.sort((a,b)=>b.rank-a.rank||a.symbol.localeCompare(b.symbol)).slice(0,MAX_CANDIDATES);
}
function historicalSessionsForSymbol(bars:MomentumBar[],currentSessionDate:string):{history:HistoricalMomentumSession[];dailyBars:HistoricalDailyBar[]}{
  const grouped=new Map<string,MomentumBar[]>();
  for(const bar of bars){
    const date=marketSessionDate(new Date(bar.timestamp));
    if(!date||date>=currentSessionDate||!marketSessionOpen(new Date(bar.timestamp))||!validBar(bar))continue;
    const rows=grouped.get(date)??[];
    rows.push(bar);grouped.set(date,rows);
  }
  const dates=[...grouped.keys()].sort().slice(-5);
  const history:HistoricalMomentumSession[]=[];
  const dailyBars:HistoricalDailyBar[]=[];
  for(const date of dates){
    const rows=(grouped.get(date)??[]).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
    if(!rows.length)continue;
    const volume=rows.reduce((sum,bar)=>sum+bar.volume,0);
    const dollarVolume=rows.reduce((sum,bar)=>sum+((bar.high+bar.low+bar.close)/3)*bar.volume,0);
    if(volume<=0||!Number.isFinite(dollarVolume)||dollarVolume<=0)continue;
    history.push({sessionDate:date,sessionStartTimestamp:sessionStartTimestamp(date),bars:rows});
    dailyBars.push({sessionDate:date,close:rows[rows.length-1].close,volume,vwap:dollarVolume/volume});
  }
  return {history,dailyBars};
}
function baselineForIndex(record:StoredMomentumBaseline|undefined,index:number):MomentumBaseline|null{
  if(!record||index<0||index>=78)return null;
  const sameTime=record.sameTimeOfDayMedianVolumeByInterval[index];
  if(!Number.isFinite(sameTime)||sameTime<=0||record.averageDailyDollarVolume<=0)return null;
  return {
    status:"ok",reason:"Five prior IEX sessions at the same five-minute interval.",
    sameTimeOfDayMedianVolume:sameTime,averageDailyDollarVolume:record.averageDailyDollarVolume,
    volumeSampleSessions:record.volumeSampleSessions,dollarVolumeSampleSessions:record.dollarVolumeSampleSessions,
    liquidityCoverage:"single-venue",
  };
}
function quoteSpread(snapshot:{quoteBid:number|null;quoteAsk:number|null;quoteAt:string|null},now:Date):number|null{
  if(snapshot.quoteBid===null||snapshot.quoteAsk===null||snapshot.quoteAt===null)return null;
  const age=(now.valueOf()-Date.parse(snapshot.quoteAt))/1000;
  if(age< -30||age>120)return null;
  const midpoint=(snapshot.quoteBid+snapshot.quoteAsk)/2;
  return midpoint>0?((snapshot.quoteAsk-snapshot.quoteBid)/midpoint)*10_000:null;
}
async function finish(
  sessionDate:string,status:"completed"|"partial"|"failed",metrics:MomentumIngestionMetrics,error:string|null,
  finishFn:Dependencies["finish"],
):Promise<void>{
  await (finishFn??finishMomentumIngestion)(sessionDate,status,metrics,error);
}

/** One idempotent scan per minute. Supabase Cron invokes the protected API route during the US regular session. */
export async function runLiveMomentumIngestion(deps:Dependencies={}):Promise<MomentumIngestionResult>{
  const now=deps.clock?.()??new Date();
  const metrics=emptyMetrics();
  if(!Number.isFinite(now.valueOf()))return {status:"unavailable",sessionDate:null,metrics,reason:"Invalid ingestion clock."};
  if(!marketSessionOpen(now))return {status:"skipped",sessionDate:marketSessionDate(now),metrics,reason:"US regular session is closed."};
  const sessionDate=marketSessionDate(now);
  if(!sessionDate)return {status:"unavailable",sessionDate:null,metrics,reason:"US session date is unavailable."};
  const claim=deps.claim??claimMomentumIngestion;
  if(!await claim(sessionDate))return {status:"skipped",sessionDate,metrics,reason:"A scan is already running or private ingestion storage is not configured."};
  let finished=false;
  try{
    const universe=await (deps.loadUniverse??getAlpacaCachedMomentumUniverse)();
    if(universe.status!=="ok"||universe.symbols.length===0){
      await finish(sessionDate,"failed",metrics,universe.reason??"The eligible US-equity universe is unavailable.",deps.finish);finished=true;
      return {status:"unavailable",sessionDate,metrics,reason:universe.reason??"The eligible US-equity universe is unavailable."};
    }
    metrics.universeCount=universe.candidateCount;
    const sessionStart=sessionStartTimestamp(sessionDate);
    const prefilterStart=new Date(Math.max(Date.parse(sessionStart),now.valueOf()-80*60_000)).toISOString();
    const prefilter=await (deps.recentBars??getAlpacaRecentMomentumBars)(universe.symbols,prefilterStart,now.toISOString(),"5Min",{maxAgeSeconds:600,maxPages:2,clock:()=>now});
    if(prefilter.status!=="ok"){
      await finish(sessionDate,"failed",metrics,prefilter.reason??"Full-universe IEX bar scan failed.",deps.finish);finished=true;
      return {status:"unavailable",sessionDate,metrics,reason:prefilter.reason??"Full-universe IEX bar scan failed."};
    }
    metrics.freshSymbols=Object.keys(prefilter.barsBySymbol).length;
    metrics.staleSymbols=prefilter.staleCount;
    metrics.missingSymbols=prefilter.missingCount;
    const candidates=chooseCandidates(prefilter.barsBySymbol,sessionDate,now);
    metrics.candidateCount=candidates.length;
    if(!candidates.length){
      await finish(sessionDate,"completed",metrics,null,deps.finish);finished=true;
      return {status:"completed",sessionDate,metrics,reason:"No eligible symbol had a fresh, consecutive IEX five-minute bar sequence."};
    }
    const symbols=candidates.map(candidate=>candidate.symbol);
    const baselineMap=await (deps.readBaselines??readMomentumBaselines)(sessionDate,symbols);
    const missingBaselines=symbols.filter(symbol=>!baselineMap[symbol]).slice(0,MAX_NEW_BASELINES_PER_SCAN);
    let baselineWriteFailed=false;
    if(missingBaselines.length){
      const historyStart=dateDaysBefore(sessionDate,BASELINE_LOOKBACK_DAYS);
      const historical=await (deps.historicalBars??getAlpacaHistoricalMomentumBars)(missingBaselines,historyStart,sessionStart,"5Min",{maxPages:5});
      if(historical.status==="ok"){
        const records:StoredMomentumBaseline[]=[];
        for(const symbol of missingBaselines){
          const grouped=historicalSessionsForSymbol(historical.barsBySymbol[symbol]??[],sessionDate);
          const curve=computeMomentumBaselineCurve(sessionDate,grouped.history,grouped.dailyBars,{lookbackSessions:5,minimumSamples:5});
          if(curve.status==="ok"&&curve.averageDailyDollarVolume!==null&&curve.sameTimeOfDayMedianVolumeByInterval.length===78){
            records.push({
              symbol,sameTimeOfDayMedianVolumeByInterval:curve.sameTimeOfDayMedianVolumeByInterval,
              averageDailyDollarVolume:curve.averageDailyDollarVolume,
              volumeSampleSessions:curve.volumeSampleSessions,dollarVolumeSampleSessions:curve.dollarVolumeSampleSessions,
            });
          }
        }
        if(records.length){
          const saved=await (deps.recordBaselines??recordMomentumBaselines)(sessionDate,records);
          if(saved!==records.length)baselineWriteFailed=true;
          for(const record of records)baselineMap[record.symbol]=record;
        }
      }else baselineWriteFailed=true;
    }
    const currentBars=await (deps.historicalBars??getAlpacaHistoricalMomentumBars)(symbols,sessionStart,now.toISOString(),"5Min",{maxPages:2});
    if(currentBars.status!=="ok"){
      await finish(sessionDate,"failed",metrics,currentBars.reason??"Current-session IEX bars are unavailable.",deps.finish);finished=true;
      return {status:"unavailable",sessionDate,metrics,reason:currentBars.reason??"Current-session IEX bars are unavailable."};
    }
    const snapshots=await (deps.snapshots??getAlpacaMomentumSnapshots)(symbols);
    if(snapshots.status!=="ok"){
      await finish(sessionDate,"failed",metrics,snapshots.reason??"Current IEX quote snapshots are unavailable.",deps.finish);finished=true;
      return {status:"unavailable",sessionDate,metrics,reason:snapshots.reason??"Current IEX quote snapshots are unavailable."};
    }
    const intervalIndex=Math.floor((now.valueOf()-Date.parse(sessionStart))/300_000);
    const baselineReadyCount=symbols.filter(symbol=>baselineForIndex(baselineMap[symbol],intervalIndex)!==null).length;
    metrics.baselineReady=baselineReadyCount;
    metrics.baselinePending=Math.max(0,candidates.length-baselineReadyCount);
    const observations:MomentumCandidateObservation[]=[];
    for(const symbol of symbols){
      const baseline=baselineForIndex(baselineMap[symbol],intervalIndex);
      if(!baseline)continue;
      const snapshot=snapshots.snapshots[symbol];
      if(!snapshot)continue;
      const sessionBars=sessionBarsForDate(currentBars.barsBySymbol[symbol]??[],sessionDate);
      if(!contiguousTail(sessionBars,5,6))continue;
      observations.push({
        symbol,sessionStartTimestamp:sessionStart,sessionBars,barIntervalMinutes:5,baseline,
        spreadBps:quoteSpread(snapshot,now),maxBarAgeSeconds:600,
      });
    }
    const batch=await (deps.assess??runMomentumAssessmentBatch)(observations,{clock:()=>now});
    metrics.assessed=batch.assessed;metrics.detected=batch.detected;metrics.stored=batch.stored;
    metrics.skipped=batch.skipped+Math.max(0,baselineReadyCount-observations.length)+metrics.baselinePending;metrics.storageFailedBatches=batch.storageFailedBatches;
    const currentDataPending=baselineReadyCount>observations.length;
    const status=batch.status==="unavailable"||batch.status==="partial"||metrics.baselinePending>0||currentDataPending||baselineWriteFailed?"partial":"completed";
    const reason=status==="completed"?null:
      baselineWriteFailed?"Some historical IEX baselines could not be persisted.":
      metrics.baselinePending>0?"Some candidates are waiting for five valid prior IEX sessions or a same-time-of-day baseline.":
      currentDataPending?"Some candidates do not yet have six consecutive current-session IEX bars or a fresh quote snapshot.":
      batch.storageFailedBatches>0?"Some momentum signals could not be stored.":
      batch.status==="unavailable"?"Momentum assessment batch was unavailable.":"Some candidates were skipped.";
    await finish(sessionDate,status,metrics,reason,deps.finish);finished=true;
    return {status,sessionDate,metrics,reason};
  }catch(error){
    const reason=error instanceof Error?error.message:"Live Momentum Radar ingestion failed.";
    if(!finished)await finish(sessionDate,"failed",metrics,reason,deps.finish);
    return {status:"unavailable",sessionDate,metrics,reason};
  }
}
