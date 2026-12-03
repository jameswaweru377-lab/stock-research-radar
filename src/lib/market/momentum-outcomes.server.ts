/** Server-only forward outcome measurements. No orders, predictions or live SIP calls. */
import {dailyReportConfig} from "../studio/daily-report-server";
import {momentumStoreRpc} from "./momentum-store.server";
import {loadDelayedOutcomeBars} from "./momentum-ingestion.server";
import {measureForwardPath,type ForwardPath} from "./momentum-forward-path";
import {regularSessionBounds} from "./momentum-scan-slot";
import type {MomentumBar} from "./momentum-engine";
export type DueOutcome={id:string;symbol:string;sessionDate:string;createdAt:string};
type Row={id:string}&ForwardPath;
export type StoredOutcome=Row&{referenceAt:string;measuredAt:string;source:"alpaca-sip-delayed"};
type Deps={maxGroups?:number;now?:Date;due?:()=>Promise<DueOutcome[]>;load?:(symbols:string[],start:number,end:number)=>Promise<Record<string,MomentumBar[]>>;save?:(rows:Row[])=>Promise<number>};
const MINUTE=60000,uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const time=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const mark=(v:unknown)=>v===null||typeof v==="number"&&Number.isFinite(v)&&v>=-1&&v<=1000;
async function rpc(name:"radar_momentum_outcomes_due"|"radar_momentum_outcomes_record"|"radar_momentum_outcomes_recent",params:Record<string,unknown>={}){
 const config=dailyReportConfig();if(!config)throw Error("Outcome storage unavailable");
 return momentumStoreRpc(name,params,config,fetch);
}
function validDue(v:unknown):v is DueOutcome{
 return record(v)&&typeof v.id==="string"&&uuid.test(v.id)&&typeof v.symbol==="string"&&/^[A-Z][A-Z0-9.-]{0,14}$/.test(v.symbol)&&typeof v.sessionDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v.sessionDate)&&time(v.createdAt);
}
function validRow(v:unknown):v is Row{
 return record(v)&&typeof v.id==="string"&&uuid.test(v.id)&&["mark5","mark15","high15","low15"].every(k=>mark(v[k]));
}
export async function runDueMomentumOutcomes(deps:Deps={}):Promise<{checked:number;stored:number}>{
 const now=deps.now??new Date();let due:DueOutcome[];
 try{
  const raw=await (deps.due??(()=>rpc("radar_momentum_outcomes_due")))();
  if(!Array.isArray(raw)||raw.length>12||!raw.every(validDue))return {checked:0,stored:0};
  due=raw;
 }catch{return {checked:0,stored:0};}
 const groups=new Map<string,{start:number;end:number;events:DueOutcome[]}>(),rows:Row[]=[];
 for(const event of due){
  const bounds=regularSessionBounds(event.sessionDate),start=Math.floor(Date.parse(event.createdAt)/MINUTE)*MINUTE+MINUTE;
  if(!bounds||start<bounds.start||now.valueOf()<start+30*MINUTE)continue;
  const end=Math.min(bounds.end,start+15*MINUTE);
  if(end<=start){rows.push({id:event.id,mark5:null,mark15:null,high15:null,low15:null});continue;}
  const key=event.sessionDate+":"+start;
  if(!groups.has(key)&&groups.size>=Math.min(4,Math.max(1,deps.maxGroups??4)))continue;
  if(!groups.has(key))groups.set(key,{start,end,events:[]});
  groups.get(key)!.events.push(event);
 }
 const load=deps.load??((s,a,b)=>loadDelayedOutcomeBars(s,a,b,now));
 for(const group of groups.values()){
  try{
   const data=await load([...new Set(group.events.map(e=>e.symbol))],group.start,group.end);
   for(const event of group.events){
    const bars=(data[event.symbol]??[]).filter(b=>Date.parse(b.timestamp)+MINUTE<=group.end);
    const row={id:event.id,...measureForwardPath(bars,group.start)};
    if(validRow(row))rows.push(row);
   }
  }catch{/* Retry on a later scan, never invent an outcome. */}
 }
 if(!rows.length)return {checked:0,stored:0};
 try{
  const stored=await (deps.save??(async r=>{const result=await rpc("radar_momentum_outcomes_record",{p_rows:r});return typeof result==="number"?result:0;}))(rows);
  return {checked:rows.length,stored:Number.isInteger(stored)&&stored>=0&&stored<=rows.length?stored:0};
 }catch{return {checked:rows.length,stored:0};}
}
export async function readMomentumOutcomes():Promise<{status:"ready"|"unavailable";outcomes:StoredOutcome[]}>{
 try{
  const raw=await rpc("radar_momentum_outcomes_recent");
  if(!Array.isArray(raw)||raw.length>100||!raw.every(v=>record(v)&&v.source==="alpaca-sip-delayed"&&time(v.referenceAt)&&time(v.measuredAt)&&validRow(v)))throw Error("Invalid outcome data");
  return {status:"ready",outcomes:raw as StoredOutcome[]};
 }catch{return {status:"unavailable",outcomes:[]};}
}
