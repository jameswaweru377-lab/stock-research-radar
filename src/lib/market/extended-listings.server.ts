import {marketSessionState,marketSessionTradingDate} from "../studio/market-session";
import {isPhase,phases} from "./extended-listings";
import {getCloudflareContext} from "@opennextjs/cloudflare";
import {type ExtendedPage,type Phase} from "./extended-listings";
type Binding={fetch(request:Request):Promise<Response>};
export async function readExtendedPage(phase:Phase,raw:Record<string,string|string[]|undefined>={},binding?:Binding):Promise<ExtendedPage|null>{
 try{
  binding??=(getCloudflareContext().env as unknown as {MARKET_LISTINGS?:Binding}).MARKET_LISTINGS;
  if(!binding)return null;
  const params=new URLSearchParams({mode:phase});
  for(const key of ["q","page","sort","quick","thin","meta","kind","sector","cap"])if(typeof raw[key]==="string")params.set(key,raw[key]);
  const response=await binding.fetch(new Request("https://market-listings.internal/listings?"+params,{signal:AbortSignal.timeout(3000)}));
  if(!response.ok||Number(response.headers.get("content-length"))>256000){await response.body?.cancel();return null;}
  const data=await response.json() as ExtendedPage;
  return data.version===1&&data.phase===phase&&Array.isArray(data.rows)&&data.rows.length<=30&&Number.isFinite(Date.parse(data.asOf))?data:null;
 }catch{return null;}
}

/** Read the current extended phase, or latest completed phase when closed, without provider calls. */
export async function readCurrentExtendedContext(now:Date,regularSession?:string){
 const live=marketSessionState(now);
 if(isPhase(live)){const data=await readExtendedPage(live);return data?.status==="ok"&&data.session===marketSessionTradingDate(now)?data.marketContext:undefined;}
 if(live!=="closed")return undefined;
 const candidates=await Promise.all(phases.map(phase=>readExtendedPage(phase,{meta:"1"})));
 const latest=candidates.filter(d=>d?.status==="ok"&&d.symbolsWithTrades>0).sort((a,b)=>Date.parse(b!.asOf)-Date.parse(a!.asOf))[0];
 if(!latest||regularSession&&latest.session<regularSession||latest.session===regularSession&&latest.phase!=="after-hours")return undefined;
 if(!isPhase(latest.phase))return undefined;
 const data=await readExtendedPage(latest.phase);return data?.marketContext;
}
