import {dailyReportConfig} from './daily-report-server';
import {runLuna,type LunaReport} from './luna';
import type {NewsEvidence} from './types';
export function lunaEnabled(){return process.env.RADAR_PRIVATE_SITE_ENABLED==='true'&&process.env.RADAR_LUNA_ENABLED==='true'&&!!process.env.OPENAI_API_KEY}
async function rpc(name:string,body:Record<string,unknown>={}){
  const cfg=dailyReportConfig();if(!cfg)throw Error('AI budget store unavailable');
  const r=await fetch(cfg.url+'/rest/v1/rpc/radar_luna_'+name,{method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({...body,p_token:cfg.token}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!r.ok)throw Error('AI budget store unavailable');const text=await r.text();if(text.length>250000)throw Error('Oversized response');return JSON.parse(text) as unknown;
 }
export async function readLuna(){
 if(!lunaEnabled())return {status:'disabled',dayUsed:0,monthUsed:0,reports:[]};
 try{
 const data=await rpc('read') as {dayUsed:number;monthUsed:number;reports:LunaReport[]};
 return {...data,status:'ready'};
 }catch{return {status:'unavailable',dayUsed:null,monthUsed:null,reports:[]}}
}
export async function contributeLuna(getNews:()=>Promise<NewsEvidence>){
 if(!lunaEnabled())return {status:'disabled',dayUsed:0,monthUsed:0,reports:[]};
 try{
  // Prove the ledger is reachable before any paid provider request.
  await rpc('read');
  const status=await runLuna(await getNews(),new Date(),async keys=>{
   const key=await rpc('reserve',{p_keys:keys});return typeof key==='string'?key:null;
  },async request=>{
   const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(request),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
   if(!response.ok)return null;const raw=await response.text();return raw.length<=100000?JSON.parse(raw):null;
  },async(report:LunaReport)=>{if(await rpc('save',{p_key:report.key,p_report:report})!==true)throw Error('Report not saved')});
  const data=await rpc('read') as {dayUsed:number;monthUsed:number;reports:LunaReport[]};
  return {...data,status};
 }catch{return {status:'unavailable',dayUsed:null,monthUsed:null,reports:[]}}
}
