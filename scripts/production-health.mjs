import {performance} from "node:perf_hooks";
import {pathToFileURL} from "node:url";
export const routes=["/",...Array.from({length:10},(_,i)=>`/market-analysis?page=${i+1}`),"/market-analysis?q=NVDA","/market-analysis?mode=after-hours","/market-movers","/chart/NVDA","/stocks/NVDA","/chart/crypto/BTC-USD","/portfolio","/crypto-markets","/notifications"];
const limit=2000;
export async function runHealth({base="https://stock-research-radar.jameswaweru377.workers.dev",cookie="",token="",fetcher=fetch,clock=()=>performance.now(),log=console.log}={}){
 const origin=new URL(base);if(origin.pathname!=="/"||origin.search||origin.hash||origin.username||origin.password||!(origin.origin==="https://stock-research-radar.jameswaweru377.workers.dev"||["localhost","127.0.0.1"].includes(origin.hostname)))throw Error("Invalid health target");
 const results=[];let currentCookie=cookie;
 for(let pass=1;pass<=3;pass++)for(const path of routes){
  const started=clock();let status=null,reason="";
  try{
   const response=await fetcher(new URL(path,origin),{redirect:"manual",headers:{...(currentCookie?{Cookie:currentCookie}:token?{"x-radar-health-token":token}:{}),Accept:"text/html"},signal:AbortSignal.timeout(limit)});
   status=response.status;const body=await response.text();
   // Carry rotated owner cookies only in memory, never emit them or follow redirects.
   if(currentCookie&&typeof response.headers.getSetCookie==="function"){
    const cookies=new Map(currentCookie.split(/;\s*/).filter(Boolean).map(part=>{const at=part.indexOf("=");return [part.slice(0,at),part.slice(at+1)];}));
    for(const header of response.headers.getSetCookie()){const part=header.split(";",1)[0],at=part.indexOf("="),name=part.slice(0,at);if(["__Host-radar-access","__Host-radar-refresh","radar-access","radar-refresh"].includes(name))cookies.set(name,part.slice(at+1));}
    currentCookie=[...cookies].map(([k,v])=>k+"="+v).join("; ");
   }
   if(status!==200)reason=`HTTP ${status}`;
   if(/(?:Error\s*1102|Worker exceeded resource limits|exceeded resource limits)/i.test(body))reason="Cloudflare 1102/resource limits";
   if(path.startsWith("/market-analysis")&&/Listings are being prepared|Completed-session snapshot unavailable|Listing data is unavailable\./i.test(body))reason="Listing snapshot unavailable";
  }catch(error){reason=error?.name==="TimeoutError"||error?.name==="AbortError"?"Timeout >2s":"Request failure";}
  const ms=Math.round(clock()-started);if(ms>limit&&!reason)reason="Latency >2s";
  const result={pass,path,status,ms,ok:!reason,reason};results.push(result);log(JSON.stringify(result));
 }
 const failed=results.filter(r=>!r.ok).length;const times=results.map(r=>r.ms).sort((a,b)=>a-b);
 const summary={requests:results.length,failed,p50Ms:times[Math.floor(times.length/2)],p95Ms:times[Math.ceil(times.length*0.95)-1],maxMs:times.at(-1)};log(JSON.stringify(summary));return {summary,results};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {summary}=await runHealth({base:process.env.RADAR_HEALTH_URL,cookie:process.env.RADAR_HEALTH_COOKIE,token:process.env.RADAR_HEALTH_TOKEN});if(summary.failed)process.exitCode=1;
}
