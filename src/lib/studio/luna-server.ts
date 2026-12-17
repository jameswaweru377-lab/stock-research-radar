import {fetchWithoutRedirect} from '../fetch-without-redirect';
import {dailyReportConfig} from './daily-report-server';
import {runLuna,makeRequest,type LunaReport} from './luna';
import {checkModel,providerFailure} from './luna-diagnostics';
import {readProviderUsage,type TokenPeriod} from './luna-usage';
import {triageNews} from './news-triage';
import {triageBinding} from './news-triage.server';
import {secFilingEvents} from './luna-sec-events';
import {verificationCandidates,rankedVerificationScope,groupVerificationCandidates} from './luna-verification';
import type {StudioSnapshot,NewsEvidence} from './types';
export function lunaEnabled(){return process.env.RADAR_PRIVATE_SITE_ENABLED==='true'&&process.env.RADAR_LUNA_ENABLED==='true'&&!!process.env.OPENAI_API_KEY}
export async function rpc(name:string,body:Record<string,unknown>={}){
  const cfg=dailyReportConfig();if(!cfg)throw Error('AI budget store unavailable');
  const r=await fetchWithoutRedirect(cfg.url+'/rest/v1/rpc/radar_luna_'+name,{method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({...body,p_token:cfg.token}),cache:'no-store',signal:AbortSignal.timeout(6000)});
  if(!r.ok)throw Error('AI budget store unavailable');const text=await r.text();if(text.length>250000)throw Error('Oversized response');return JSON.parse(text) as unknown;
 }
export async function readLuna(){
 if(!lunaEnabled())return {status:'disabled',dayUsed:0,monthUsed:0,reports:[]};
 try{
 const data=await rpc('read') as {dayUsed:number;monthUsed:number;dayTokens?:TokenPeriod;monthTokens?:TokenPeriod;reports:LunaReport[]};
 return {...data,status:'ready'};
 }catch{return {status:'unavailable',dayUsed:null,monthUsed:null,reports:[]}}
}
/** Up to 200 saved reviews for the scorecard; falls back to the latest 20 if the history function is not installed yet. */
export async function readLunaHistory():Promise<{status:'ready'|'disabled'|'unavailable';reports:LunaReport[];history:'full'|'recent'}>{
 if(!lunaEnabled())return {status:'disabled',reports:[],history:'recent'};
 try{const rows=await rpc('history',{p_limit:200});if(Array.isArray(rows))return {status:'ready',reports:rows as LunaReport[],history:'full'};}catch{}
 const recent=await readLuna();
 return {status:recent.status==='ready'?'ready':'unavailable',reports:recent.reports as LunaReport[],history:'recent'};
}
export async function diagnoseLunaModel(){
 if(!lunaEnabled())return {status:'disabled'};
 return {status:await checkModel(process.env.OPENAI_API_KEY!)};
}
export async function contributeLuna(getNews:()=>Promise<NewsEvidence>,mode:'manual'|'automatic'|'verification'='manual',getSnapshot?:()=>Promise<StudioSnapshot>,scopeLimit=15){
 if(!lunaEnabled())return {status:'disabled',dayUsed:0,monthUsed:0,reports:[]};
 try{
  // Prove the ledger is reachable before any paid provider request.
  const ledger=await rpc('read') as {dayUsed:number;monthUsed:number;dayTokens?:TokenPeriod;monthTokens?:TokenPeriod;reports:LunaReport[]};
  if(ledger.dayUsed>=20||ledger.monthUsed>=600)return {...ledger,status:'no-permit'};
  const started=Date.now();let lastReservation=0;
  const snapshot=getSnapshot?await getSnapshot().catch(()=>null):null;
  const feed=snapshot&&(snapshot.news.status==='ok'||mode==='verification')?snapshot.news:await getNews(),now=new Date();
  let reason:string|undefined,reservedKey:string|undefined;
  const reserve=async(keys:string[])=>{
   const key=await rpc('reserve',{p_keys:keys});if(typeof key==='string'){reservedKey=key;lastReservation=Date.now();return key;}return null;
  };
  const infer=async(request:ReturnType<typeof makeRequest>)=>{
   try{
   const response=await fetchWithoutRedirect('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(request),cache:'no-store',signal:AbortSignal.timeout(20000)});
   if(!response.ok){reason=providerFailure(response.status);return null;}
   const raw=await response.text();reason='unusable-model-response';if(raw.length>100000)return null;
   const parsed:unknown=JSON.parse(raw);const usage=readProviderUsage(parsed);
   if(usage&&reservedKey){try{if(await rpc('record_usage',{p_key:reservedKey,p_input:usage.input,p_output:usage.output})!==true)console.warn('[luna] token usage not recorded');}catch{console.warn('[luna] token usage not recorded');}}
   return parsed;
   }catch{reason='network-or-response-error';return null;}
  };
  const save=async(report:LunaReport)=>{reason='report-save-failed';if(await rpc('save',{p_key:report.key,p_report:report})!==true)throw Error('Report not saved')};
  const official=snapshot&&mode!=='verification'?secFilingEvents(snapshot,now):[];
  const candidates=snapshot?verificationCandidates(snapshot,now,scopeLimit):[];
  const scope=snapshot?rankedVerificationScope(snapshot,now,scopeLimit):[];
  const groups=groupVerificationCandidates(candidates,ledger.reports,now);
  const scan={screened:scope.length,eligible:candidates.length,skipped:scope.length-candidates.length,alreadyReviewed:candidates.length-groups.reduce((n,g)=>n+g.symbols.length,0),reviewed:0,requests:0,rankings:scope.map(c=>({symbol:c.symbol,score:c.score})),deferred:groups.reduce((n,g)=>n+g.symbols.length,0)};
  let status='no-events';
  async function runOne(kind:'manual'|'automatic'|'verification',events:typeof groups=[]){
   reservedKey=undefined;
   // Free Workers AI ranks headlines only after the Luna budget check passed, so it runs at most once per Luna attempt.
   const result=await runLuna(feed,now,reserve,infer,save,kind,events,kind==='verification'?[]:official,news=>triageNews(news,triageBinding()));
   if(reservedKey){scan.requests++;}
   if(result==='completed'&&events.length){scan.reviewed+=events[0].symbols.length;scan.deferred-=events[0].symbols.length;}
   return result;
  }
  if(mode!=='verification')status=await runOne(mode);
  if(mode!=='manual'&&snapshot&&status!=='unavailable'){
   for(const group of groups){
    if(scan.requests>=3||ledger.dayUsed+scan.requests>=15||ledger.monthUsed+scan.requests>=600||Date.now()-started>175000)break;
    if(lastReservation){const delay=Math.max(0,61000-(Date.now()-lastReservation));if(Date.now()-started+delay>175000)break;await new Promise(resolve=>setTimeout(resolve,delay));}
    const result=await runOne('verification',[group]);
    if(result==='unavailable'){status=result;break;}
    if(result==='completed'||status!=='completed')status=result;
   }
  }
  if(mode==='verification'&&scan.alreadyReviewed>0&&scan.deferred===0&&scan.reviewed===0)status='already-reviewed';
  const data=await rpc('read') as {dayUsed:number;monthUsed:number;dayTokens?:TokenPeriod;monthTokens?:TokenPeriod;reports:LunaReport[]};
  if(status==='unavailable'){reason=reason??'ledger-or-reservation-failed';console.warn('[luna] '+reason);return {...data,status,reason,...(mode!=='manual'?{scan}:{})};}
  return {...data,status,...(mode!=='manual'?{scan}:{})};
 }catch{return {status:'unavailable',dayUsed:null,monthUsed:null,reports:[]}}
}

