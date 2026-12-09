import {assertSecUserAgent,isSecUserAgentConfigured} from "./client";
import {createSharedSecLimiter,sharedSecLimiterConfigured} from "./shared-limiter";

type Env=Record<string,string|undefined>;
type Deps={env?:Env;fetcher?:typeof fetch;reserve?:()=>Promise<void>};
const official=/^https:\/\/(?:www\.sec\.gov\/(?:files\/company_tickers\.json|Archives\/edgar\/data\/\d{1,10}\/\d{18}\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,150}\.(?:html?|xml|json))|data\.sec\.gov\/(?:submissions\/CIK\d{10}(?:-submissions-\d{3,6})?\.json|api\/xbrl\/companyfacts\/CIK\d{10}\.json))$/;
export function isAllowedSecResearchUrl(url:string){return typeof url==="string"&&url.length<=300&&!url.includes("..")&&official.test(url);}
export function secContentConfigured(env:Env=process.env){
 return env.RADAR_PRIVATE_SITE_ENABLED==="true"&&isSecUserAgentConfigured(env.SEC_USER_AGENT)&&sharedSecLimiterConfigured(env);
}
/** One owner-requested, allowlisted request after the existing distributed SEC permit.
 * No local limiter fallback, raw durable cache, redirects, or automated retry. */
export async function fetchSecResearchDocument(url:string,{env=process.env,fetcher=fetch,reserve=createSharedSecLimiter(env)}:Deps={}):Promise<string>{
 if(!secContentConfigured(env)||!isAllowedSecResearchUrl(url))throw Error("SEC content access unavailable.");
 await reserve();
 const json=url.endsWith(".json"),xml=url.endsWith(".xml");
 const limit=json?16_000_000:xml?1_000_000:12_000_000;
 const response=await fetcher(url,{method:"GET",headers:{"User-Agent":assertSecUserAgent(env.SEC_USER_AGENT),Accept:json?"application/json":xml?"application/xml,text/xml":"text/html"},cache:"no-store",redirect: "manual",signal:AbortSignal.timeout(12_000)});
 const contentType=response.headers.get("content-type")?.toLowerCase()??"";
 if(!response.ok||!response.body||Number(response.headers.get("content-length"))>limit||
   !(json?contentType.includes("json"):xml?/xml|octet-stream/.test(contentType):/html|xhtml/.test(contentType))){await response.body?.cancel();throw Error("SEC evidence unavailable or exceeded its size limit.");}
 const reader=response.body.getReader(),decoder=new TextDecoder();let bytes=0,text="";
 try{while(true){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>limit){await reader.cancel();throw Error("SEC evidence exceeded its size limit.");}text+=decoder.decode(next.value,{stream:true});}return text+decoder.decode();}finally{reader.releaseLock();}
}
