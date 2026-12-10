/** Keeps results in the running server's memory. The Cloudflare build has no Next data cache
 * (OpenNext's default stores nothing), so without this every refresh downloads everything again.
 * Only finished results are kept: Workers cannot share a pending request between visitors. */
export function memoryCache<A extends unknown[],R>(load:(...args:A)=>Promise<R>,seconds:number,max=40){
 const saved=new Map<string,{until:number;value:R}>();
 return async(...args:A):Promise<R>=>{
  const key=JSON.stringify(args),hit=saved.get(key);
  if(hit&&hit.until>Date.now())return hit.value;
  const value=await load(...args);
  saved.delete(key);saved.set(key,{until:Date.now()+seconds*1000,value});
  if(saved.size>max)saved.delete(saved.keys().next().value!);
  return value;
 };
}
