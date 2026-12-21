import {readBoundedJsonBody} from '../bounded-json';
import {fetchWithoutRedirect} from '../fetch-without-redirect';
import {unstable_cache} from 'next/cache';
import {dailyReportConfig} from './daily-report-server';
import {getAlpacaHistory} from '../history-feed';
import {parseTargetBand,parseIdentities,parseCalls,evaluateCalls,type TargetBand,type Accuracy} from './sentisense-data';
const enabled=()=>process.env.RADAR_PRIVATE_SITE_ENABLED==='true'&&process.env.RADAR_SENTISENSE_ENABLED==='true'&&/^ss_live_[A-Za-z0-9_-]{8,128}$/.test(process.env.SENTISENSE_API_KEY??'');
async function reserve(){
 const cfg=dailyReportConfig();if(!cfg)return false;
 try{const response=await fetchWithoutRedirect(cfg.url+'/rest/v1/rpc/radar_sentisense_reserve',{method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({p_token:cfg.token}),cache:'no-store',signal:AbortSignal.timeout(6000)});return response.ok&&await response.json()===true}catch{return false}
}
async function request(path:string):Promise<unknown>{
 if(!enabled()||!await reserve())return null;
 try{
 const response=await fetchWithoutRedirect('https://app.sentisense.ai/api/v1/analyst/'+path,{headers:{Accept:'application/json','X-SentiSense-API-Key':process.env.SENTISENSE_API_KEY!},cache:'no-store',signal:AbortSignal.timeout(8000)});
 if(!response.ok||!response.headers.get('content-type')?.includes('application/json')){await response.body?.cancel().catch(()=>{});return null;}
 return await readBoundedJsonBody(response,256000);
 }catch{return null}
}
const valid=(s:string)=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(s);
const loadTargets=unstable_cache(async(symbol:string):Promise<TargetBand|null>=>{
 const band=parseTargetBand(await request(encodeURIComponent(symbol)+'/consensus'),symbol);
 return band?{...band,retrievedAt:new Date().toISOString()}:null;
},['sentisense-targets-v2'],{revalidate:86400});
export async function ownerPriceTargets(symbol:string):Promise<TargetBand|null>{return enabled()&&valid(symbol)?loadTargets(symbol):null}
type AnalystResult={name:string;slug:string;accuracy:Accuracy;calls:number};
/** retrievedAt is when the reports were fetched from SentiSense (the result is cached up to a week). */
export type AnalystAccuracy={retrievedAt:string|null;analysts:AnalystResult[]};
const loadAccuracy=unstable_cache(async(symbol:string):Promise<AnalystAccuracy>=>{
 const now=new Date(),today=now.toISOString().slice(0,10);
 const people=parseIdentities(await request(encodeURIComponent(symbol)+'/coverage'),symbol);
 if(!people.length)return {retrievedAt:null,analysts:[]};
 // Only fetch completed historical sessions within the existing bounded Alpaca history window.
 const end=new Date(now.getTime()-2*86400000).toISOString().slice(0,10);
 const start=new Date(Date.parse(end)-1090*86400000).toISOString().slice(0,10);
 const calls=await Promise.all(people.map(async p=>({p,calls:parseCalls(await request('people/'+encodeURIComponent(p.slug)+'/calls?limit=25&offset=0'),symbol,now)})));
 const retrievedAt=now.toISOString();
 if(!calls.some(x=>x.calls.some(c=>c.date<today&&Date.parse(c.date)+365*86400000<Date.parse(end))))return {retrievedAt,analysts:calls.map(({p,calls})=>({...p,calls:calls.length,accuracy:evaluateCalls(calls,[],now)}))};
 const prices=await getAlpacaHistory({symbol,start,end}).catch(()=>[]);
 return {retrievedAt,analysts:calls.map(({p,calls})=>({...p,calls:calls.length,accuracy:evaluateCalls(calls,prices,now)}))};
},['sentisense-accuracy-v2'],{revalidate:604800});
export async function ownerAnalystAccuracy(symbol:string):Promise<AnalystAccuracy>{return enabled()&&valid(symbol)?loadAccuracy(symbol):{retrievedAt:null,analysts:[]}}
