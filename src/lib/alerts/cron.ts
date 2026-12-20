import {notificationConfig,notificationRpc,sendTelegram,telegramConfigured,type AlertRow} from "./delivery";
import {candidates,defaults,fresh,parseSettings,quiet,digestSlot,type Snapshot,type History} from "./engine";
import {levelAlerts,markReached} from "./levels";
import {marketSessionState,marketSessionTradingDate,previousMarketSessionDate} from "../studio/market-session";
import {sendAlertPush,pushConfiguration} from "../studio/web-push-server";
import {fetchWithoutRedirect} from "../fetch-without-redirect";
import {momentumAlerts} from "./momentum";
import {phaseAlerts,type PhaseListing} from "./phase";
import {validPhaseChanges} from "../market/phase-changes";
import {readMomentumSignals} from "../market/momentum-store.server";
import {dailyReportConfig} from "../studio/daily-report-server";
type Env=Record<string,string|undefined>;
type Binding={fetch(request:Request):Promise<Response>};
export async function engineRpc(env:Env,action:string,data:unknown=null,fetcher:typeof fetch=fetch,rpcName="radar_notification_engine"){
 const cfg=notificationConfig(env);if(!cfg)throw Error("Notification storage unavailable");
 const r=await fetchWithoutRedirect(cfg.base+"/rest/v1/rpc/"+rpcName,{method:"POST",headers:{apikey:cfg.key,"Content-Type":"application/json"},body:JSON.stringify({p_token:cfg.token,p_owner:cfg.owner,p_action:action,p_data:data}),signal:AbortSignal.timeout(6000),cache:"no-store"},fetcher);
 if(!r.ok){await r.body?.cancel();throw Error("Notification engine storage unavailable")}
 return r.json();
}
export async function runAlerts(now:Date,env:Env,binding:Binding|undefined,fetcher:typeof fetch=fetch,log=console.info){
 if(!notificationConfig(env))return;
 const start=Date.now();let requests=0;
 const counted:typeof fetch=(input,init)=>{requests++;return fetcher(input,init)};
 try{
  const state=await engineRpc(env,"state",null,counted);
  const settings=state.settings===null?defaults:parseSettings(state.settings);
  if(!settings||!Array.isArray(state.watchlist)||!Array.isArray(state.history))throw Error("Invalid alert settings");
  const phase=marketSessionState(now),session=marketSessionTradingDate(now),slot=digestSlot(now);
  const snapshots:Snapshot[]=[];
  const read=async(p:string,d:string|null)=>{
   if(!binding||!d||p==="closed")return;
   requests++;
   try{
    const r=await binding.fetch(new Request("https://listings.internal/alert-snapshot?phase="+p+"&session="+d,{signal:AbortSignal.timeout(5000)}));
    if(!r.ok){await r.body?.cancel();return}
    const reader=r.body?.getReader();if(!reader)return;
    const decoder=new TextDecoder();let bytes=0,raw="";
    try{while(true){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>12*1024*1024){await reader.cancel();return}raw+=decoder.decode(next.value,{stream:true})}raw+=decoder.decode()}finally{reader.releaseLock()}
    const s=JSON.parse(raw);if(s.phase===p&&s.session===d&&Array.isArray(s.rows)&&s.rows.length<=25000)snapshots.push(s);
   }catch{/* Missing data produces no alert. */}
  };
  await read(phase,session);
  if(slot&&slot.kind!==phase)await read(slot.kind,slot.date);
  if(slot?.kind==="overnight")await read("after-hours",previousMarketSessionDate(new Date(slot.date+"T12:00:00Z")));
  let strong:string[]=[];
  if(binding&&phase==="regular"){requests++;try{const r=await binding.fetch(new Request("https://listings.internal/strong-set",{signal:AbortSignal.timeout(4000)}));if(r.ok){const f=await r.json() as {version?:number;symbols?:unknown};if(f.version===1&&Array.isArray(f.symbols)&&f.symbols.length<=5000)strong=f.symbols.filter((x):x is string=>typeof x==="string");}else await r.body?.cancel();}catch{/* No list, no strong-drop alerts. */}}
  const alerts=candidates(now,settings,state.watchlist as string[],snapshots,state.history as History[],strong);
  // Momentum Radar stage changes; missing storage or a failed read produces no alert.
  if(settings.momentum&&phase!=="closed"){
   const config=dailyReportConfig(env);
   if(config){requests++;const feed=await readMomentumSignals({config,fetcher:counted,clock:()=>now});
    for(const row of momentumAlerts(now,feed.events,state.history as History[]))if(!alerts.some(a=>a.dedupe_key===row.dedupe_key))alerts.push(row);}
  }
  // Lifecycle phase moves for watchlist stocks, from the weekly SEC frames; a failed read produces no alert.
  if(settings.phase&&binding)for(const row of await readPhaseAlerts(now,binding,state.watchlist as string[],state.history as History[],()=>requests++))if(!alerts.some(a=>a.dedupe_key===row.dedupe_key))alerts.push(row);
  // Your own price levels: each fires once, then is marked reached in your saved settings.
  const current=snapshots.find(s=>s.phase===phase&&s.session===session&&fresh(s,now));
  const levels=levelAlerts(settings.levels,current,state.history as History[]);
  for(const row of levels.alerts)if(!alerts.some(a=>a.dedupe_key===row.dedupe_key))alerts.push(row);
  for(const row of alerts)await notificationRpc(env,"insert",{p_row:row},counted);
  if(levels.reached.length&&current)await engineRpc(env,"save-settings",{...settings,levels:markReached(settings.levels,levels.reached,current.session)},counted);
  const blocked=quiet(now,settings)||!settings.telegram||!telegramConfigured(env);
  const reason=quiet(now,settings)?"not pushed: quiet hours":!settings.telegram?"not pushed: channel disabled":"not pushed: Telegram not set up";
  for(let i=0;i<15;i++){
   const claim=await engineRpc(env,"claim",{limit:settings.dailyLimit,quiet:blocked,reason},counted) as (AlertRow&{id:string})|null;
   if(!claim)break;
   const result=await sendTelegram(claim,env,counted);
   if(result==="Sent")await notificationRpc(env,"telegram-delivered",{p_id:claim.id},counted);
   else await engineRpc(env,"failed",{id:claim.id},counted);
  }
  if(pushConfiguration(env)){
   for(let i=0;i<15;i++){
    const claim=await engineRpc(env,"claim",{limit:settings.dailyLimit,quiet:quiet(now,settings)||!settings.phonePush},counted,"radar_notification_push_claim") as (AlertRow&{id:string;created_at:string})|null;
    if(!claim)break;
    const status=await sendAlertPush(claim,{env,fetcher:counted});
    await engineRpc(env,"result",{id:claim.id,status:status.toLowerCase()},counted,"radar_notification_push_claim");
   }
  }
  return {alerts:alerts.length,requests};
 }finally{log("Radar alerts cron",{durationMs:Date.now()-start,subrequests:requests})}
}

async function readPhaseAlerts(now:Date,binding:Binding,watchlist:string[],history:History[],count:()=>void){
 try{
  count();
  const r=await binding.fetch(new Request("https://listings.internal/phase-changes",{signal:AbortSignal.timeout(4000)}));
  if(!r.ok){await r.body?.cancel();return []}
  const file=await r.json();if(!validPhaseChanges(file))return [];
  const tracked=new Set(watchlist);
  const symbols=[...new Set(file.changes.filter(c=>tracked.has(c.symbol)).map(c=>c.symbol))].slice(0,30);
  if(!symbols.length)return [];
  count();
  const l=await binding.fetch(new Request("https://listings.internal/listings?symbols="+symbols.join(","),{signal:AbortSignal.timeout(4000)}));
  if(!l.ok){await l.body?.cancel();return []}
  const lookup=await l.json() as {lookupVersion?:number;rows?:PhaseListing[]};
  if(lookup.lookupVersion!==2||!Array.isArray(lookup.rows))return [];
  return phaseAlerts(now,file,watchlist,lookup.rows.filter(row=>symbols.includes(row.symbol)),history);
 }catch{return []}
}
