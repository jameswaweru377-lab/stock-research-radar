/** Server-only Web Push: RFC 8292 VAPID and RFC 8030 no-data POST. No message payload or private research data. */
import { createCipheriv, createDecipheriv, createECDH, createHash, createPrivateKey, randomBytes, sign, timingSafeEqual, type KeyObject } from "node:crypto";
import {encryptPushPayload} from "./web-push-payload";
import {fetchWithoutRedirect} from "../fetch-without-redirect";
import { priorNySessionCandidate } from "./daily-report";

type Env = Record<string,string|undefined>;
type Config = { base:string; publishable:string; owner:string; token:string; sealKey:Buffer; publicKey:string; privateKey:KeyObject; subject:string; cookieName:string };
type Dependencies={env?:Env;fetcher?:typeof fetch;clock?:()=>Date};
export type PushDelivery={status:"disabled"|"unavailable"|"attempted";attempted:number;accepted:number;expired:number};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const DIGEST=/^[a-f0-9]{64}$/;
const CIPHER=/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{1,2800}$/;
const MAX_SUBSCRIPTIONS=4;
const NO_STORE={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","X-Content-Type-Options":"nosniff"};
const record=(value:unknown):value is Record<string,unknown>=>typeof value==="object"&&value!==null&&!Array.isArray(value);
class PushError extends Error { constructor(message:string,public status=400){super(message);} }
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:NO_STORE});
const digestEndpoint=(endpoint:string)=>createHash("sha256").update(endpoint,"utf8").digest("hex");

/** Reject unrecognized hosts, ports, URL credentials, escaped paths, queries, fragments and redirects. */
export function validatePushEndpoint(value:unknown):string|null {
  if(typeof value!=="string"||value.length>2048||!/^https:\/\//.test(value))return null;
  // Hard allowlist of specific provider resources, narrower than vendor-wide domains.
  const paths=[
    /^https:\/\/fcm\.googleapis\.com\/fcm\/send\/[A-Za-z0-9_:-]{1,1900}$/,
    /^https:\/\/updates\.push\.services\.mozilla\.com\/wpush\/v2\/[A-Za-z0-9_-]{1,1900}$/,
    /^https:\/\/web\.push\.apple\.com\/[A-Za-z0-9_-]{1,1900}$/,
  ];
  if(!paths.some(pattern=>pattern.test(value)))return null;
  try {const url=new URL(value);return url.href===value&&url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash?value:null;}catch{return null;}
}
function base64(value:unknown,bytes:number):Buffer|null{
  if(typeof value!=="string"||! /^[A-Za-z0-9_-]+$/.test(value))return null;
  const buffer=Buffer.from(value,"base64url");return buffer.length===bytes&&buffer.toString("base64url")===value?buffer:null;
}
export function pushConfiguration(env:Env=process.env):Config|null {
  const base=(env.SUPABASE_URL??"").replace(/\/$/,"");const publishable=env.SUPABASE_PUBLISHABLE_KEY??"";const owner=env.RADAR_RESEARCH_OWNER_ID??"";const token=env.RADAR_PUSH_TOKEN??"";const subject=env.RADAR_PUSH_VAPID_SUBJECT??"";
  if(env.RADAR_PUSH_ENABLED!=="true"||env.RADAR_CLOUD_SYNC_ENABLED!=="true"||env.RADAR_STUDIO_REPORT_ENABLED!=="true"||!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(base)||!/^sb_publishable_[A-Za-z0-9_-]{20,200}$/.test(publishable)||!UUID.test(owner)||!DIGEST.test(token)||[env.CRON_SECRET,env.RADAR_STUDIO_REPORT_TOKEN,env.RADAR_SEC_LIMIT_TOKEN,env.RADAR_RESEARCH_API_TOKEN].includes(token)||subject.length>260||!/^mailto:[A-Za-z0-9._+%-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(subject))return null;
  if(env.RADAR_PRIVATE_SITE_ENABLED==="true"&&env.RADAR_INVESTMENT_OWNER_ID?.toLowerCase()!==owner.toLowerCase())return null;
  const sealKey=base64(env.RADAR_PUSH_ENCRYPTION_KEY,32);const pub=base64(env.RADAR_PUSH_VAPID_PUBLIC_KEY,65);const priv=base64(env.RADAR_PUSH_VAPID_PRIVATE_KEY,32);
  if(!sealKey||!pub||!priv||pub[0]!==4||timingSafeEqual(sealKey,priv))return null;
  try{
    const ecdh=createECDH("prime256v1");ecdh.setPrivateKey(priv);
    if(!timingSafeEqual(ecdh.getPublicKey(),pub))return null;
    const privateKey=createPrivateKey({format:"jwk",key:{kty:"EC",crv:"P-256",x:pub.subarray(1,33).toString("base64url"),y:pub.subarray(33,65).toString("base64url"),d:priv.toString("base64url")}});
    return {base,publishable,owner:owner.toLowerCase(),token,sealKey,publicKey:pub.toString("base64url"),privateKey,subject,cookieName:env.RADAR_PRIVATE_SITE_ENABLED==="true"?(env.NODE_ENV==="production"?"__Host-radar-access":"radar-access"):(env.NODE_ENV==="production"?"__Secure-radar-account":"radar-account")};
  }catch{return null;}
}
export function signVapid(endpoint:string,config:Config,now=new Date()):string{
  if(!validatePushEndpoint(endpoint)||!Number.isFinite(now.getTime()))throw Error("Invalid push request");
  const header=Buffer.from(JSON.stringify({typ:"JWT",alg:"ES256"})).toString("base64url");
  const claims=Buffer.from(JSON.stringify({aud:new URL(endpoint).origin,exp:Math.floor(now.getTime()/1000)+3600,sub:config.subject})).toString("base64url");
  const unsigned=`${header}.${claims}`;
  const signature=sign("sha256",Buffer.from(unsigned),{key:config.privateKey,dsaEncoding:"ieee-p1363"}).toString("base64url");
  return `vapid t=${unsigned}.${signature}, k=${config.publicKey}`;
}
function associated(config:Config,digest:string){return Buffer.from(`radar-push-v1:${config.owner}:${digest}`);}
/** Encrypt bearer-capability URLs at rest. Empty-data pushes do not require subscription p256dh/auth keys. */
export function encryptEndpoint(endpoint:string,config:Config):{digest:string;ciphertext:string}{
  if(!validatePushEndpoint(endpoint))throw Error("Unsupported browser push endpoint");
  const digest=digestEndpoint(endpoint);const iv=randomBytes(12);const cipher=createCipheriv("aes-256-gcm",config.sealKey,iv);
  cipher.setAAD(associated(config,digest));const ciphertext=Buffer.concat([cipher.update(endpoint,"utf8"),cipher.final()]);
  return {digest,ciphertext:`v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ciphertext.toString("base64url")}`};
}
export function decryptEndpoint(digest:string,ciphertext:string,config:Config):string|null{
  if(!DIGEST.test(digest)||!CIPHER.test(ciphertext))return null;
  try{
    const [,ivText,tagText,data]=ciphertext.split(".");const iv=base64(ivText,12),tag=base64(tagText,16);
    if(!iv||!tag)return null;const encrypted=Buffer.from(data,"base64url");if(encrypted.toString("base64url")!==data||encrypted.length>2048)return null;
    const decipher=createDecipheriv("aes-256-gcm",config.sealKey,iv);decipher.setAAD(associated(config,digest));decipher.setAuthTag(tag);
    const endpoint=new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat([decipher.update(encrypted),decipher.final()]));
    return validatePushEndpoint(endpoint)&&digestEndpoint(endpoint)===digest?endpoint:null;
  }catch{return null;}
}
function sameOrigin(request:Request,required:boolean){
  const origin=request.headers.get("origin"),site=request.headers.get("sec-fetch-site");
  return ((!required&&origin===null)||origin===new URL(request.url).origin)&&(site===null||site==="same-origin");
}
function cookieToken(request:Request,config:Config):string{
  const values=(request.headers.get("cookie")??"").split(";").map(s=>s.trim()).filter(s=>s.startsWith(config.cookieName+"="));
  const token=values.length===1?values[0].slice(config.cookieName.length+1):"";
  if(token.length>3500||! /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))throw new PushError("Sign in to the owner account to manage browser push consent.",401);
  return token;
}
async function boundedJson(response:Response,maxBytes:number):Promise<unknown>{
  const reader=response.body?.getReader();if(!reader)throw Error("Missing response");const decoder=new TextDecoder("utf-8",{fatal:true});let total=0,text="";
  try{while(true){const next=await reader.read();if(next.done)break;total+=next.value.byteLength;if(total>maxBytes){await reader.cancel();throw Error("Response too large");}text+=decoder.decode(next.value,{stream:true});}text+=decoder.decode();return JSON.parse(text);}finally{reader.releaseLock();}
}
async function verifyOwner(request:Request,config:Config,fetcher:typeof fetch){
  const auth=cookieToken(request,config);let response:Response;
  try{response=await fetchWithoutRedirect(config.base+"/auth/v1/user",{headers:{apikey:config.publishable,Authorization:`Bearer ${auth}`,Accept:"application/json"},cache:"no-store",signal:AbortSignal.timeout(6000)},fetcher);}catch{throw new PushError("Owner verification is unavailable.",503);}
  if(response.status===401||response.status===403){await response.body?.cancel();throw new PushError("Sign in to the owner account again.",401);}
  if(!response.ok){await response.body?.cancel();throw new PushError("Owner verification is unavailable.",503);}
  let user:unknown;try{user=await boundedJson(response,64_000);}catch{throw new PushError("Owner verification is unavailable.",503);}
  if(!record(user)||typeof user.id!=="string"||user.id.toLowerCase()!==config.owner||user.is_anonymous!==false||user.role!=="authenticated"||typeof user.email!=="string"||user.email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)||typeof user.email_confirmed_at!=="string"||!Number.isFinite(Date.parse(user.email_confirmed_at))||Array.isArray(user.factors)&&user.factors.some(factor=>record(factor)&&factor.status==="verified"))throw new PushError("The configured verified owner account is required.",403);
}
async function requestBody(request:Request):Promise<Record<string,unknown>>{
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))throw new PushError("JSON is required.",415);
  if(Number(request.headers.get("content-length")??"0")>4096)throw new PushError("Request is too large.",413);
  const reader=request.body?.getReader();if(!reader)throw new PushError("Request body is required.");
  let total=0,text="";const decoder=new TextDecoder("utf-8",{fatal:true});
  try{while(true){const next=await reader.read();if(next.done)break;total+=next.value.byteLength;if(total>4096){await reader.cancel();throw new PushError("Request is too large.",413);}text+=decoder.decode(next.value,{stream:true});}text+=decoder.decode();const value:unknown=JSON.parse(text);if(!record(value))throw Error();return value;}catch(error){if(error instanceof PushError)throw error;throw new PushError("Invalid request.");}finally{reader.releaseLock();}
}
type Rpc="radar_studio_push_alert"|"radar_studio_push_account"|"radar_studio_push_claim"|"radar_studio_push_expire";
async function rpc(config:Config,name:Rpc,params:Record<string,unknown>,fetcher:typeof fetch):Promise<unknown>{
  const response=await fetchWithoutRedirect(`${config.base}/rest/v1/rpc/${name}`,{method:"POST",headers:{apikey:config.publishable,Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify({...params,p_token:config.token,p_owner:config.owner}),cache:"no-store",signal:AbortSignal.timeout(4000)},fetcher);
  if(!response.ok){await response.body?.cancel();throw new PushError("Push consent storage is unavailable.",503);}
  return boundedJson(response,24_000);
}
function answerError(error:unknown){return error instanceof PushError?json({status:"unavailable",reason:error.message},error.status):json({status:"unavailable",reason:"Browser push is unavailable."},503);}
function normalizeAccountResult(value:unknown,action:string):Record<string,unknown>{
  if(!record(value)||typeof value.status!=="string")throw new PushError("Push consent storage is unavailable.",503);
  if(action==="overview"&&value.status==="ready"&&Number.isInteger(value.count)&&typeof value.count==="number"&&value.count>=0&&value.count<=MAX_SUBSCRIPTIONS)return {status:"ready",count:value.count};
  if((action==="status"||action==="subscribe")&&value.status==="registered"&&typeof value.expiresAt==="string"&&Number.isFinite(Date.parse(value.expiresAt)))return {status:"registered",expiresAt:new Date(value.expiresAt).toISOString()};
  if(action==="status"&&value.status==="not-registered")return {status:"not-registered"};
  if(action==="subscribe"&&value.status==="limit")throw new PushError("Device limit reached. Revoke an old subscription or all devices before enabling another.",409);
  if((action==="unsubscribe"||action==="revoke-all")&&value.status==="revoked")return {status:"revoked"};
  throw new PushError("Push consent storage is unavailable.",503);
}
export function createPushHandlers(deps:Dependencies={}){
  const fetcher=deps.fetcher??fetch;
  function cfg(){const config=pushConfiguration(deps.env??process.env);if(!config)throw new PushError("Background delivery is disabled pending owner, storage and dedicated push configuration.",503);return config;}
  async function GET(request:Request){try{
    if(!sameOrigin(request,false))throw new PushError("Same-origin requests only.",403);
    const config=cfg();await verifyOwner(request,config,fetcher);
    const result=normalizeAccountResult(await rpc(config,"radar_studio_push_account",{p_action:"overview",p_endpoint_digest:null,p_ciphertext:null},fetcher),"overview");
    return json({...result,publicKey:config.publicKey});
  }catch(error){return answerError(error);}}
  async function POST(request:Request){try{
    if(!sameOrigin(request,true))throw new PushError("Same-origin requests only.",403);
    const config=cfg();await verifyOwner(request,config,fetcher);
    const body=await requestBody(request);const action=body.action;
    if(typeof action!=="string"||!["subscribe","unsubscribe","status","revoke-all","subscribe-alerts","alert-status"].includes(action))throw new PushError("Unsupported consent action.");
    const expected=action==="revoke-all"?["action"]:action==="subscribe-alerts"?["action","endpoint","p256dh","auth"]:["action","endpoint"];
    if(Object.keys(body).length!==expected.length||expected.some(key=>!Object.hasOwn(body,key)))throw new PushError("Unexpected request fields.");
    const endpoint=action==="revoke-all"?null:validatePushEndpoint(body.endpoint);if(action!=="revoke-all"&&!endpoint)throw new PushError("This browser's push endpoint is unsupported.");
    if((action==="subscribe-alerts"||action==="alert-status")&&endpoint){
      const digest=digestEndpoint(endpoint);
      if(action==="alert-status")return json(normalizeAccountResult(await rpc(config,"radar_studio_push_alert",{p_action:"status",p_digest:digest},fetcher),"status"));
      const keys=sealAlertKeys(body.p256dh,body.auth,digest,config);
      if(!keys)throw new PushError("Invalid subscription keys");
      const encrypted=encryptEndpoint(endpoint,config);
      return json(normalizeAccountResult(await rpc(config,"radar_studio_push_alert",{p_action:"renew",p_digest:digest,p_ciphertext:encrypted.ciphertext,p_keys:keys},fetcher),"subscribe"));
    }
    const encrypted=action==="subscribe"&&endpoint?encryptEndpoint(endpoint,config):null;
    const result=await rpc(config,"radar_studio_push_account",{p_action:action,p_endpoint_digest:endpoint?digestEndpoint(endpoint):null,p_ciphertext:encrypted?.ciphertext??null},fetcher);
    return json(normalizeAccountResult(result,action));
  }catch(error){return answerError(error);}}
  return {GET,POST};
}

type Claimed={digest:string;ciphertext:string;consentedAt:string};
function claimed(value:unknown):Claimed[]|null{
  if(!Array.isArray(value)||value.length>MAX_SUBSCRIPTIONS)return null;
  const hits:Claimed[]=[];
  for(const row of value){if(!record(row)||typeof row.digest!=="string"||!DIGEST.test(row.digest)||typeof row.ciphertext!=="string"||!CIPHER.test(row.ciphertext)||typeof row.consentedAt!=="string"||!Number.isFinite(Date.parse(row.consentedAt))||hits.some(hit=>hit.digest===row.digest))return null;hits.push({digest:row.digest,ciphertext:row.ciphertext,consentedAt:row.consentedAt});}
  return hits;
}
/** Called from the independently authenticated daily job only for a verified recent session archive.
 * Atomic DB claim prevents duplicate attempts, even after crashes. No retries, payload, or recipient logs. */
export async function sendDailyReportPush(session:string,deps:Dependencies={}):Promise<PushDelivery>{
  const env=deps.env??process.env;const fetcher=deps.fetcher??fetch;const now=(deps.clock??(()=>new Date()))();
  const empty=(status:PushDelivery["status"]):PushDelivery=>({status,attempted:0,accepted:0,expired:0});
  if(env.RADAR_PUSH_ENABLED!=="true")return empty("disabled");
  const config=pushConfiguration(env);if(!config||priorNySessionCandidate(now)!==session)return empty("unavailable");
  try{
    const rows=claimed(await rpc(config,"radar_studio_push_claim",{p_session:session},fetcher));if(!rows)return empty("unavailable");
    const targets=rows.map(row=>({...row,endpoint:decryptEndpoint(row.digest,row.ciphertext,config)}));
    if(targets.some(row=>row.endpoint===null))return empty("unavailable");
    const results=await Promise.all(targets.map(async(row)=>{
      try{
        // No data => no stored subscription p256dh/auth keys and no encryption content-encoding needed.
        const endpoint=row.endpoint!;const response=await fetcher(endpoint,{method:"POST",headers:{Authorization:signVapid(endpoint,config,now),TTL:"3600",Urgency:"normal",Topic:"radar-daily-report","Content-Length":"0"},body:new Uint8Array(0),redirect: "manual",cache:"no-store",signal:AbortSignal.timeout(5000)});
        const expired=response.status===404||response.status===410;const accepted=response.ok;await response.body?.cancel();
        if(expired)try{await rpc(config,"radar_studio_push_expire",{p_endpoint_digest:row.digest,p_consented_at:row.consentedAt},fetcher);}catch{/* No retry and no provider details. */}
        return {accepted,expired};
      }catch{return {accepted:false,expired:false};}
    }));
    return {status:"attempted",attempted:results.length,accepted:results.filter(r=>r.accepted).length,expired:results.filter(r=>r.expired).length};
  }catch{return empty("unavailable");}
}

function sealAlertKeys(p256dh:unknown,auth:unknown,digest:string,config:Config){
 const pub=base64(p256dh,65),secret=base64(auth,16);if(!pub||pub[0]!==4||!secret)return null;
 try{const check=createECDH("prime256v1");check.generateKeys();check.computeSecret(pub);
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",config.sealKey,iv);cipher.setAAD(Buffer.from("radar-push-keys:"+config.owner+":"+digest));
 const data=Buffer.concat([cipher.update(Buffer.concat([pub,secret])),cipher.final()]);return "v1."+iv.toString("base64url")+"."+cipher.getAuthTag().toString("base64url")+"."+data.toString("base64url")}catch{return null}
}
function openAlertKeys(value:unknown,digest:string,config:Config){
 if(typeof value!=="string"||!CIPHER.test(value))return null;
 try{const [,iv,tag,data]=value.split(".");const decoder=createDecipheriv("aes-256-gcm",config.sealKey,Buffer.from(iv,"base64url"));
 decoder.setAAD(Buffer.from("radar-push-keys:"+config.owner+":"+digest));decoder.setAuthTag(Buffer.from(tag,"base64url"));
 const out=Buffer.concat([decoder.update(Buffer.from(data,"base64url")),decoder.final()]);return out.length===81?{pub:out.subarray(0,65),auth:out.subarray(65)}:null}catch{return null}
}
export async function sendAlertPush(row:{title:string;body:string;url:string;created_at:string},deps:Dependencies={}):Promise<"Sent"|"Not set up"|"Failed">{
 const env=deps.env??process.env,fetcher=deps.fetcher??fetch,config=pushConfiguration(env);
 if(!config)return "Not set up";
 if(!/^\/(notifications|market-analysis|stocks\/[A-Z][A-Z0-9.-]{0,9})$/.test(row.url)||!Number.isFinite(Date.parse(row.created_at)))return "Failed";
 try{
 const raw=await rpc(config,"radar_studio_push_alert",{p_action:"targets",p_at:row.created_at},fetcher);
 if(!Array.isArray(raw)||raw.length>4)return "Failed";if(!raw.length)return "Not set up";
 const targets=raw.map(r=>({r,endpoint:decryptEndpoint(r.digest,r.ciphertext,config),keys:openAlertKeys(r.keys,r.digest,config)}));
 if(targets.some(t=>!t.endpoint||!t.keys||!Number.isFinite(Date.parse(t.r.consentedAt))))return "Failed";
 const payload=Buffer.from(JSON.stringify({title:row.title.slice(0,120),body:row.body.slice(0,500),url:row.url}));
 const results=await Promise.all(targets.map(async({r,endpoint,keys})=>{
  try{const body=encryptPushPayload(payload,keys!.pub,keys!.auth);const response=await fetchWithoutRedirect(endpoint!,{method:"POST",headers:{Authorization:signVapid(endpoint!,config),TTL:"900",Urgency:"normal","Content-Encoding":"aes128gcm","Content-Type":"application/octet-stream"},body:new Uint8Array(body),signal:AbortSignal.timeout(5000)},fetcher);
  const ok=response.ok,expired=response.status===404||response.status===410;await response.body?.cancel();
  if(expired)await rpc(config,"radar_studio_push_expire",{p_endpoint_digest:r.digest,p_consented_at:r.consentedAt},fetcher);return ok}catch{return false}
 }));
 return results.some(Boolean)?"Sent":"Failed";
 }catch{return "Failed"}
}
