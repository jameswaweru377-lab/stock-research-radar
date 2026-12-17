import {fetchWithoutRedirect} from '../fetch-without-redirect';
import {dailyReportConfig} from './daily-report-server';
export type FreeProvider='finnhub'|'alpha-vantage';
/** Distributed, fail-closed permit; one attempt consumes one permit even on provider error. */
export async function reserveFreeProvider(provider:FreeProvider,fetcher:typeof fetch=fetch):Promise<boolean>{
 const cfg=dailyReportConfig();if(!cfg)return false;
 try{const res=await fetchWithoutRedirect(cfg.url+'/rest/v1/rpc/radar_free_provider_reserve',{method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({p_token:cfg.token,p_provider:provider}),cache:'no-store',signal:AbortSignal.timeout(6000)},fetcher);return res.ok&&await res.json()===true}catch{return false}
}
