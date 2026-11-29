import {dailyReportConfig} from './daily-report-server';
import {runLuna,type LunaReport} from './luna';
import {checkModel,providerFailure} from './luna-diagnostics';
import {readProviderUsage,type TokenPeriod} from './luna-usage';
import {verificationCandidates} from './luna-verification';
import type {StudioSnapshot,NewsEvidence} from './types';
export function lunaEnabled(){return process.env.RADAR_PRIVATE_SITE_ENABLED==='true'&&process.env.RADAR_LUNA_ENABLED==='true'&&!!process.env.OPENAI_API_KEY}
async function rpc(name:string,body:Record<string,unknown>={}){
  const cfg=dailyReportConfig();if(!cfg)throw Error('AI budget store unavailable');
  const r=await fetch(cfg.url+'/rest/v1/rpc/radar_luna_'+name,{method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({...body,p_token:cfg.token}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!r.ok)throw Error('AI budget store unavailable');const text=await r.text();if(text.length>250000)throw Error('Oversized response');return JSON.parse(text) as unknown;
 }
export async function readLuna(){
 if(!lunaEnabled())return {status:'disabled',dayUsed:0,monthUsed:0,reports:[]};
 try{
 const data=await rpc('read') as {dayUsed:number;monthUsed:number;dayTokens?:TokenPeriod;monthTokens?:TokenPeriod;reports:LunaReport[]};
 return {...data,status:'ready'};
 }catch{return {status:'unavailable',dayUsed:null,monthUsed:null,reports:[]}}
}
export async function diagnoseLunaModel(){
 if(!lunaEnabled())return {status:'disabled'};
 return {status:await checkModel(process.env.OPENAI_API_KEY!)};
}
export async function contributeLuna(getNews:()=>Promise<NewsEvidence>,mode:'manual'|'automatic'|'verification'='manual',getSnapshot?:()=>Promise<StudioSnapshot>){
 if(!lunaEnabled())return {status:'disabled',dayUsed:0,monthUsed:0,reports:[]};
 try{
  // Prove the ledger is reachable before any paid provider request.
  const ledger=await rpc('read') as {dayUsed:number;monthUsed:number;dayTokens?:TokenPeriod;monthTokens?:TokenPeriod;reports:LunaReport[]};
  if(ledger.dayUsed>=20||ledger.monthUsed>=600)return {...ledger,status:'no-permit'};
  const snapshot=getSnapshot?await getSnapshot().catch(()=>null):null;
  const feed=snapshot&&(snapshot.news.status==='ok'||mode==='verification')?snapshot.news:await getNews(),now=new Date();
  let reason:string|undefined,reservedKey:string|undefined;
  const status=await runLuna(feed,now,async keys=>{
   const key=await rpc('reserve',{p_keys:keys});if(typeof key==='string'){reservedKey=key;return key;}return null;
  },async request=>{
   try{
   const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(request),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
   if(!response.ok){reason=providerFailure(response.status);return null;}
   const raw=await response.text();reason='unusable-model-response';if(raw.length>100000)return null;
   const parsed:unknown=JSON.parse(raw);const usage=readProviderUsage(parsed);
   if(usage&&reservedKey){try{if(await rpc('record_usage',{p_key:reservedKey,p_input:usage.input,p_output:usage.output})!==true)console.warn('[luna] token usage not recorded');}catch{console.warn('[luna] token usage not recorded');}}
   return parsed;
   }catch{reason='network-or-response-error';return null;}
  },async(report:LunaReport)=>{reason='report-save-failed';if(await rpc('save',{p_key:report.key,p_report:report})!==true)throw Error('Report not saved')},mode,snapshot?verificationCandidates(snapshot,now):[]);
  const data=await rpc('read') as {dayUsed:number;monthUsed:number;dayTokens?:TokenPeriod;monthTokens?:TokenPeriod;reports:LunaReport[]};
  if(status==='unavailable'){reason=reason??'ledger-or-reservation-failed';console.warn('[luna] '+reason);return {...data,status,reason};}
  return {...data,status};
 }catch{return {status:'unavailable',dayUsed:null,monthUsed:null,reports:[]}}
}
