import {fetchWithoutRedirect} from "../fetch-without-redirect";
type Env=Record<string,string|undefined>;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const path=/^\/(notifications|market-analysis|stocks\/[A-Z][A-Z0-9.-]{0,9})$/;
const origin="https://stock-research-radar.jameswaweru377.workers.dev";
export type AlertRow={kind:"test"|"watchlist-move"|"runner"|"event"|"digest";symbol?:string;title:string;body:string;url:string;dedupe_key:string;data:{source:string;asOf:string;[key:string]:unknown}};
export type ChannelResult="Sent"|"Not set up"|"Failed";
export function telegramConfigured(env:Env){return /^\d+:[A-Za-z0-9_-]+$/.test(env.TELEGRAM_BOT_TOKEN??"")&&/^-?\d+$/.test(env.TELEGRAM_CHAT_ID??"")}
export function notificationConfig(env:Env){
 const base=env.SUPABASE_URL?.replace(/\/$/,""),key=env.SUPABASE_PUBLISHABLE_KEY,owner=env.RADAR_RESEARCH_OWNER_ID,token=env.RADAR_NOTIFICATION_TOKEN;
 if(!base||!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(base)||!key||!/^sb_publishable_[A-Za-z0-9_-]{20,200}$/.test(key)||!owner||!uuid.test(owner)||!token||!/^[a-f0-9]{64}$/.test(token)||[env.RADAR_PUSH_TOKEN,env.RADAR_STUDIO_REPORT_TOKEN,env.CRON_SECRET,env.RADAR_SEC_LIMIT_TOKEN].includes(token))return null;
 return {base,key,owner,token};
}
export async function notificationRpc(env:Env,action:"status"|"insert"|"telegram-delivered",params:Record<string,unknown>={},fetcher:typeof fetch=fetch){
 const cfg=notificationConfig(env);if(!cfg)throw Error("Notification storage not configured");
 const response=await fetchWithoutRedirect(cfg.base+"/rest/v1/rpc/radar_notification_server",{method:"POST",headers:{apikey:cfg.key,"Content-Type":"application/json"},body:JSON.stringify({...params,p_owner:cfg.owner,p_token:cfg.token,p_action:action}),signal:AbortSignal.timeout(5000),cache:"no-store"},fetcher);
 if(!response.ok){await response.body?.cancel();throw Error("Notification storage unavailable")}
 return await response.json();
}
export async function sendTelegram(row:AlertRow,env:Env,fetcher:typeof fetch=fetch):Promise<ChannelResult>{
 if(!telegramConfigured(env))return "Not set up";
 if(!path.test(row.url))return "Failed";
 try{
  const response=await fetchWithoutRedirect("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text:row.title+"\n"+row.body+"\n"+origin+row.url,link_preview_options:{is_disabled:true}}),signal:AbortSignal.timeout(5000),cache:"no-store"},fetcher);
  if(!response.ok){await response.body?.cancel();return "Failed"}
  const result=await response.json();return result?.ok===true?"Sent":"Failed";
 }catch{return "Failed"}
}
export async function insertAndDeliver(row:AlertRow,env:Env,fetcher:typeof fetch=fetch){
 const result=await notificationRpc(env,"insert",{p_row:row},fetcher);
 if(result?.id===null)return {inApp:"Already recorded",telegram:"Skipped",reason:"Duplicate notification"};
 if(typeof result?.id!=="string"||!uuid.test(result.id))throw Error("Notification storage unavailable");
 const telegram=await sendTelegram(row,env,fetcher);
 let reason=telegram==="Failed"?"Telegram delivery failed":undefined;
 if(telegram==="Sent"){
  try{const saved=await notificationRpc(env,"telegram-delivered",{p_id:result.id},fetcher);if(saved?.recorded!==true)throw Error()}catch{reason="Telegram accepted the message; delivery timestamp could not be saved"}
 }
 return {inApp:"Sent",telegram,reason,id:result.id};
}
