import {createHash} from "node:crypto";
import type {ArchiveBucket} from "../studio/score-archive-r2";
import {FORWARD_SYMBOLS,launchState,valid,type FBar,type ForwardState} from "./forward-test";
import {isResearchSession,researchSessions} from "./research-calendar";
import {marketSessionOpen,firstSessionOpeningAfter} from "../studio/market-session";
const ROOT="forward-test/v2/",HEAD=ROOT+"head.json",LEGACY="forward-test/v1/state.json";
type Observation={symbol:string;bar:FBar;factor:number;revision:number;received:string;conflict:boolean};
export type Opening={symbol:string;at:string;open:number;volume:number;feed:"iex";basis:"split"};
type FetchOpen=(date:string)=>Promise<Opening[]>;
type Proof=Opening&{received:string;revision:number;factor:number};
type Journal={openings?:Proof[];version:2;source:"Alpaca IEX";adjustment:"split";launch:ForwardState;events:Observation[];parent:string|null;through:string};
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
const key=(id:string)=>ROOT+"days/"+id+".json";
async function current(bucket:ArchiveBucket){
 const head=await bucket.get(HEAD);
 if(!head)return null;
 if(!head.etag)throw Error("Missing journal version.");
 const {id}=JSON.parse(await head.text());
 if(!/^[a-f0-9]{64}$/.test(id))throw Error("Invalid journal pointer.");
 const body=await (await bucket.get(key(id)))?.text();
 if(!body||digest(body)!==id)throw Error("Archive revision cannot be verified.");
 const journal=JSON.parse(body) as Journal;
 if(journal.version!==2||journal.source!=="Alpaca IEX"||journal.adjustment!=="split")throw Error("Unknown journal basis.");
 return {journal,id,etag:head.etag};
}
async function legacy(bucket:ArchiveBucket){
 const file=await bucket.get(LEGACY);
 return file?{...JSON.parse(await file.text()) as ForwardState,legacy:true}:null;
}
function replay(journal:Journal){
 const state=structuredClone(journal.launch);
 state.journal=true;state.through=journal.through;
 for(const e of journal.events){
  if(e.conflict){state.paused[e.symbol]="Conflicting observation on "+e.bar[0]+". Review required.";continue;}
  state.bars[e.symbol].push(e.bar);
  (state.basis??={})[e.symbol]=e.factor;
 }
 for(const s of FORWARD_SYMBOLS)state.bars[s].sort((a,b)=>a[0].localeCompare(b[0]));
 {
  state.openings={};state.received={};
  for(const e of journal.events)if(!e.conflict)state.received[e.symbol+"|"+e.bar[0]]=e.received;
  for(const p of journal.openings??[])state.openings[p.symbol+"|"+p.at.slice(0,10)]=p.at;
 }
 return state;
}
export async function readState(bucket:ArchiveBucket){
 const head=await current(bucket);
 return head?replay(head.journal):legacy(bucket);
}
export function anchorFactor(saved:FBar,anchor:FBar|undefined){
 if(!anchor||!valid(anchor)||!valid(saved)||saved[0]!==anchor[0])return null;
 const f=saved[4]/anchor[4];
 if(!Number.isFinite(f)||f<=0||[1,2,3,4].some(i=>Math.abs(Number(saved[i])/Number(anchor[i])/f-1)>0.0001))return null;
 return f;
}
const normalized=(b:FBar,f:number):FBar=>[b[0],b[1]*f,b[2]*f,b[3]*f,b[4]*f,...(b[5]===undefined?[]:[b[5]/f])] as FBar;
const same=(a:FBar,b:FBar)=>[1,2,3,4].every(i=>Math.abs(Number(a[i])-Number(b[i]))<1e-6)&&
 (a[5]===undefined||b[5]===undefined||Math.abs(a[5]-b[5])<1);
function extend(journal:Journal,raw:Record<string,FBar[]>,today:string,received:string){
 const state=replay(journal),first=firstSessionOpeningAfter(new Date(state.launchedAt));
 const expected=researchSessions(state.startDate,today).filter(d=>d<today).at(-1);
 const old=journal.through;
 if(expected&&expected>old)journal.through=expected;
 const days=new Set<string>();
 for(const symbol of FORWARD_SYMBOLS){
  const list=raw[symbol]??[],existing=new Map(state.bars[symbol].map(b=>[b[0],b]));
  const base=existing.get(state.startDate)!;
  const anchors=list.filter(x=>x[0]===state.startDate);
  const factor=anchorFactor(base,anchors[0]);
  if(!anchors.length)continue;
  const frozen=journal.launch.legacy?journal.launch.bars[symbol].at(-1)![0]:state.startDate;
  for(const row of list){
   if(row[0]<frozen||row[0]>=today||!isResearchSession(row[0])||!valid(row))continue;
   const bar=normalized(row,factor??1),prior=existing.get(row[0]);
   const conflict=anchors.length!==1||!factor||!valid(bar)||!!prior&&!same(prior,bar);
   if(prior&&!conflict)continue;
   if(row[0]!==state.startDate&&first&&row[0]<first)continue;
   if(conflict&&journal.events.some(e=>e.conflict&&e.symbol===symbol&&e.bar[0]===bar[0]&&same(e.bar,bar)))continue;
   journal.events.push({symbol,bar,factor:factor??1,revision:journal.events.length+1,received,conflict});
   if(!conflict)existing.set(row[0],bar);
   days.add(row[0]);
  }
 }
 return {changed:days.size>0||old!==journal.through,days:[...days].sort()};
}
/** A daily open alone cannot establish a 09:30 observation. Only corroborate post-launch events. */
async function corroborate(journal:Journal,raw:Record<string,FBar[]>,fetchOpen:FetchOpen,at?:Date){
 const proofs=journal.openings??=[],seen=new Set(proofs.map(p=>p.symbol+"|"+p.at.slice(0,10)));
 const candidates=journal.events.filter(e=>!e.conflict&&!seen.has(e.symbol+"|"+e.bar[0]));
 const dates=[...new Set(candidates.map(e=>e.bar[0]))].sort();
 const changed=new Set<string>();
 // One batch for the newest date plus one for historical repair. No new timer.
 for(const date of new Set(dates.length?[dates.at(-1)!,dates[0]]:[])){
  const rows=await fetchOpen(date).catch(()=>[] as Opening[]);
  const received=at??new Date();
  for(const e of candidates.filter(o=>o.bar[0]===date)){
   const matches=rows.filter(r=>r.symbol===e.symbol);
   const daily=raw[e.symbol]?.filter(b=>b[0]===date);
   if(matches.length!==1||daily?.length!==1)continue;
   const p=matches[0],stamp=Date.parse(p.at),factor=anchorFactor(e.bar,daily[0]);
   if(!factor||p.feed!=="iex"||p.basis!=="split"||!Number.isFinite(stamp)||stamp%60000||
      p.at.slice(0,10)!==date||!marketSessionOpen(new Date(stamp))||marketSessionOpen(new Date(stamp-60000))||
      stamp+960000>+received||!Number.isFinite(p.volume)||p.volume<=0||p.open!==daily[0][1])continue;
   proofs.push({...p,factor,received:received.toISOString(),revision:proofs.length+1});
   changed.add(date);
  }
 }
 return [...changed];
}
/** One conditional pointer publishes an immutable, self-contained journal. An interrupted writer leaves only an unreachable revision. */
export async function runStep(bucket:ArchiveBucket,fetchBars:(start:string)=>Promise<Record<string,FBar[]>>,at?:Date,fetchOpen?:FetchOpen){
 const now=at??new Date();
 const today=now.toISOString().slice(0,10);
 let head=await current(bucket);
 const prior=head?head.journal.launch:await legacy(bucket);
 const raw=await fetchBars(prior?.startDate??new Date(+now-420*86400000).toISOString().slice(0,10));
 const received=(at??new Date()).toISOString();
 for(let attempt=0;attempt<4;attempt++){
  const launch=head?.journal.launch??prior??launchState(Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,(raw[s]??[]).filter(b=>b[0]<today)])),at??new Date(received));
  const journal:Journal=head?.journal??{version:2,source:"Alpaca IEX",adjustment:"split",launch,events:[],parent:null,through:launch.startDate};
  const updates=head||prior?extend(journal,raw,today,received):{changed:true,days:[]};
  if(fetchOpen){
   const needsUpgrade=!journal.openings;
   const verified=await corroborate(journal,raw,fetchOpen,at);
   updates.changed ||= needsUpgrade||verified.length>0;
   updates.days=[...new Set([...updates.days,...verified])].sort();
  }
  if(!updates.changed&&head)return {status:"unchanged" as const,days:[]};
  journal.parent=head?.id??null;
  const body=JSON.stringify(journal),id=digest(body);
  if(body.length>8_000_000)throw Error("Journal size limit reached. Archive rollover required.");
  const saved=await bucket.put(key(id),body,{onlyIf:{etagDoesNotMatch:"*"}});
  if(!saved&&await (await bucket.get(key(id)))?.text()!==body)throw Error("Journal write failed.");
  const committed=await bucket.put(HEAD,JSON.stringify({id}),{onlyIf:head?{etagMatches:head.etag}:{etagDoesNotMatch:"*"}});
  if(committed)return head||prior?{status:"updated" as const,days:updates.days}:{status:"launched" as const,startDate:launch.startDate};
  head=await current(bucket);
  if(!head)throw Error("Journal pointer unavailable.");
 }
 throw Error("Concurrent update. Retry the same batch.");
}
