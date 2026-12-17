import {fetchWithoutRedirect} from '../fetch-without-redirect';
/** Internal, cross-instance request-start gate. A lost/malformed SQL response never permits an SEC request. */
type Env=Record<string,string|undefined>;
type Fetcher=(url:string,init?:RequestInit)=>Promise<Response>;
const nap=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
function config(env:Env){
 const origin=env.SUPABASE_URL?.replace(/\/$/,'')??'';const key=env.SUPABASE_PUBLISHABLE_KEY??'';const token=env.RADAR_SEC_LIMIT_TOKEN??'';
 if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(origin)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)||!/^[A-Za-z0-9_-]{43,128}$/.test(token))return null;
 return {origin,key,token};
}
export function sharedSecLimiterConfigured(env:Env=process.env):boolean{return config(env)!==null;}
export function createSharedSecLimiter(env:Env=process.env,fetcher:Fetcher=fetch,wait:(ms:number)=>Promise<void>=nap){
 return async function reserve(){
  const c=config(env);if(!c)throw new Error('SEC shared request limiter is not configured.');
  const start=Date.now();
  for(let attempt=0;attempt<25;attempt++){
   if(Date.now()-start>6000)throw new Error('SEC shared request queue is busy.');
   let response:Response;
   try{response=await fetchWithoutRedirect(c.origin+'/rest/v1/rpc/radar_reserve_sec_slot',{method:'POST',headers:{apikey:c.key,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({p_token:c.token}),cache:'no-store',signal:AbortSignal.timeout(2000)},fetcher as typeof fetch);}catch{throw new Error('SEC shared request gate is unreachable.');}
   if(!response.ok)throw new Error('SEC shared request gate rejected the reservation.');
   let delay:unknown;try{delay=await response.json();}catch{throw new Error('SEC shared request gate returned invalid data.');}
   if(typeof delay!=='number'||!Number.isSafeInteger(delay)||delay<0||delay>1500)throw new Error('SEC shared request gate returned an invalid wait.');
   if(delay===0)return;
   await wait(Math.max(20,delay));
  }
  throw new Error('SEC shared request queue is busy.');
 };
}
