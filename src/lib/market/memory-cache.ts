/** Keeps results in the running server's memory. The Cloudflare build has no Next data cache
 * (OpenNext's default stores nothing), so without this every refresh downloads everything again.
 * Only finished results are kept: Workers cannot share a pending request between visitors. */
import {createCompletedCache} from "../server-completed-cache";

export function memoryCache<A extends unknown[],R>(load:(...args:A)=>Promise<R>,seconds:number,max=40){
 const saved=createCompletedCache<string,R>(max);
 return async(...args:A):Promise<R>=>{
  const key=JSON.stringify(args),hit=saved.get(key);
  if(hit)return hit.value;
  const value=await load(...args);
  saved.set(key,value,seconds*1000);
  return value;
 };
}
