import {fetchWithoutRedirect} from '../fetch-without-redirect';
import {dailyReportConfig} from './daily-report-server';
export type FreeProvider='finnhub'|'alpha-vantage';
type Answer='granted'|'refused'|'no-answer';
/** Asks the shared database counter. "no-answer" means it couldn't be reached or read, not that the limit was hit. */
async function sharedPermit(provider:FreeProvider,fetcher:typeof fetch,config=dailyReportConfig()):Promise<Answer>{
 if(!config)return 'no-answer';
 try{
  const res=await fetchWithoutRedirect(config.url+'/rest/v1/rpc/radar_free_provider_reserve',{method:'POST',headers:{apikey:config.publishableKey,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({p_token:config.token,p_provider:provider}),cache:'no-store',signal:AbortSignal.timeout(6000)},fetcher);
  if(!res.ok)return 'no-answer';
  const body=await res.json();
  return body===true?'granted':body===false?'refused':'no-answer';
 }catch{return 'no-answer'}
}
/**
 * Backup limits for when the shared counter can't answer, kept by each running copy of the worker.
 * Finnhub's free plan allows 60 calls a minute; these stay well under it. Alpha Vantage has a small daily
 * allowance that several copies could exhaust together, so it keeps failing closed.
 */
const backupLimits:Partial<Record<FreeProvider,{minute:number;day:number}>>={finnhub:{minute:20,day:100}};
type Window={minute:number;minuteCount:number;day:string;dayCount:number};
const windows=new Map<FreeProvider,Window>();
export function backupPermit(provider:FreeProvider,now=new Date()):boolean{
 const limit=backupLimits[provider];if(!limit)return false;
 const minute=Math.floor(now.getTime()/60000),day=now.toISOString().slice(0,10);
 const w=windows.get(provider)??{minute,minuteCount:0,day,dayCount:0};
 if(w.minute!==minute){w.minute=minute;w.minuteCount=0}
 if(w.day!==day){w.day=day;w.dayCount=0}
 if(w.minuteCount>=limit.minute||w.dayCount>=limit.day){windows.set(provider,w);return false}
 w.minuteCount++;w.dayCount++;windows.set(provider,w);return true;
}
export const resetBackupPermits=()=>windows.clear();
/** Shared permit first; a refusal from the shared counter is final. Only when it can't answer does the backup limit apply. */
export async function reserveFreeProvider(provider:FreeProvider,fetcher:typeof fetch=fetch,{config,now}:{config?:ReturnType<typeof dailyReportConfig>;now?:Date}={}):Promise<boolean>{
 const answer=await sharedPermit(provider,fetcher,config===undefined?dailyReportConfig():config);
 if(answer==='granted')return true;
 if(answer==='refused')return false;
 return backupPermit(provider,now);
}
