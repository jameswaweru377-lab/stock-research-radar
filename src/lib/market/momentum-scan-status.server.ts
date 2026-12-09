import {dailyReportConfig} from "../studio/daily-report-server";
type Config=NonNullable<ReturnType<typeof dailyReportConfig>>;
export type ScanMetrics={status:"completed"|"partial"|"unavailable";universe:number;requested:number;fresh:number;candidates:number;assessed:number;detected:number;stored:number};
export type ScanResult=({slot:string}&ScanMetrics)|{status:"closed"|"already-run"|"unavailable"};
export type ScanStatus={slot:string;status:"running"|"completed"|"partial"|"unavailable";universe:number;requested:number;fresh:number;candidates:number;assessed:number;detected:number;stored:number;completedAt:string|null};
export type ScanStatusRead={status:"ready";scan:ScanStatus|null}|{status:"unavailable";scan:null};
const unavailable:ScanStatusRead={status:"unavailable",scan:null};
type Deps={config?:Config|null;fetcher?:typeof fetch};
async function rpc(name:"radar_momentum_scan_claim"|"radar_momentum_scan_complete"|"radar_momentum_scan_latest",params:Record<string,unknown>,deps:Deps={}):Promise<unknown>{
 const config=deps.config===undefined?dailyReportConfig():deps.config;
 if(!config)throw Error("Scan store unavailable");
 const r=await (deps.fetcher??fetch)(config.url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({...params,p_token:config.token}),cache:"no-store",redirect: "manual",signal:AbortSignal.timeout(6000)});
 if(!r.ok){await r.body?.cancel();throw Error("Scan store unavailable");}
 const body=await r.text();if(body.length>4096)throw Error("Invalid scan store response");return JSON.parse(body);
}
export async function claimMomentumScan(slot:string,deps:Deps={}):Promise<"claimed"|"already-run"|"unavailable">{
 try{const r=await rpc("radar_momentum_scan_claim",{p_slot:slot},deps);return r==="claimed"||r==="already-run"?r:"unavailable";}catch{return "unavailable";}
}
export async function completeMomentumScan(slot:string,metrics:ScanMetrics,deps:Deps={}):Promise<boolean>{
 try{return await rpc("radar_momentum_scan_complete",{p_slot:slot,p_metrics:metrics},deps)===true;}catch{return false;}
}
export async function readMomentumScanStatus(deps:Deps={}):Promise<ScanStatusRead>{
 try{
  const v=await rpc("radar_momentum_scan_latest",{},deps);
  if(v===null)return {status:"ready",scan:null};
  if(!v||typeof v!=="object"||Array.isArray(v))return unavailable;
  const r=v as Record<string,unknown>,limits:Record<string,number>={universe:30000,requested:10000,fresh:10000,candidates:12,assessed:12,detected:12,stored:12};
  const count=(key:string)=>{const value=r[key];return typeof value==="number"&&Number.isInteger(value)&&value>=0&&value<=limits[key];};
  if(typeof r.slot!=="string"||!Number.isFinite(Date.parse(r.slot))||!["running","completed","partial","unavailable"].includes(String(r.status))||
   !Object.keys(limits).every(count)||
   !(r.completedAt===null||typeof r.completedAt==="string"&&Number.isFinite(Date.parse(r.completedAt))))return unavailable;
  return {status:"ready",scan:r as ScanStatus};
 }catch{return unavailable;}
}
