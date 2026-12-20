import {AsyncLocalStorage} from "node:async_hooks";
import {dailyReportConfig} from "./daily-report-server";
import {addUsageCounters,installNewsUsageObserver,type UsageCounter} from "./news-usage";
import {writeNewsUsage} from "./news-usage.server";
type Context={waitUntil(p:Promise<unknown>):void};
type Collector={rows:Map<string,UsageCounter>;closed:boolean;scheduled:boolean;ctx:Context;write:(rows:UsageCounter[])=>Promise<boolean>};
const scopes=new AsyncLocalStorage<Collector>();
function flush(c:Collector){
 if(!c.rows.size||c.scheduled)return;
 c.scheduled=true;
 // Queue one aggregate write after the response; late streamed/cache work can
 // enqueue another bounded batch using the original invocation's waitUntil.
 const pending=Promise.resolve().then(async()=>{
  c.scheduled=false;
  const rows=[...c.rows.values()];c.rows.clear();
  if(rows.length)await c.write(rows);
 }).catch(()=>{/* Best effort, never retry an ambiguous commit. */});
 try{c.ctx.waitUntil(pending);}catch{/* Runtime context expired; do not affect research. */}
}
installNewsUsageObserver((source,delta)=>{
 const c=scopes.getStore();if(!c)return;
 addUsageCounters(c.rows,source,delta);
 if(c.closed)flush(c);
});
export async function collectNewsUsage<T>(ctx:Context,write:Collector["write"],run:()=>Promise<T>):Promise<T>{
 const c:Collector={rows:new Map(),closed:false,scheduled:false,ctx,write};
 try{return await scopes.run(c,run);}finally{c.closed=true;flush(c);}
}
export async function runWithNewsUsage<T>(env:Record<string,string|undefined>,ctx:Context,run:()=>Promise<T>):Promise<T>{
 const config=dailyReportConfig(env);
 return config?collectNewsUsage(ctx,rows=>writeNewsUsage(rows,config),run):run();
}
