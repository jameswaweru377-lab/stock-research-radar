import {dailyReportConfig} from "./daily-report-server";
import {fetchWithoutRedirect} from "../fetch-without-redirect";
import {validateUsageSnapshot,type UsageCounter,type UsageSnapshot} from "./news-usage";
type Config=NonNullable<ReturnType<typeof dailyReportConfig>>;
async function call(name:"radar_news_usage_record"|"radar_news_usage_read",params:Record<string,unknown>,config:Config,fetcher:typeof fetch){
 const res=await fetchWithoutRedirect(config.url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({...params,p_token:config.token}),cache:"no-store",signal:AbortSignal.timeout(4500)},fetcher);
 if(!res.ok)throw Error("News usage unavailable");
 const body=await res.text();if(body.length>100000)throw Error("News usage response too large");
 return JSON.parse(body) as unknown;
}
export async function writeNewsUsage(rows:UsageCounter[],config:Config,fetcher:typeof fetch=fetch):Promise<boolean>{
 if(!rows.length)return true;
 try{return await call("radar_news_usage_record",{p_rows:rows},config,fetcher)===true;}catch{return false;}
}
export async function readNewsUsage(config=dailyReportConfig(),fetcher:typeof fetch=fetch):Promise<UsageSnapshot|null>{
 if(!config)return null;
 try{return validateUsageSnapshot(await call("radar_news_usage_read",{},config,fetcher));}catch{return null;}
}
