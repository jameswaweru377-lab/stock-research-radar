/** Cloudflare's explicit Cache API is available without another binding.
 * Keep a small promise cache as a local fallback and to coalesce concurrent reads
 * in the same isolate. Never cache owner data, only public provider observations. */
type Entry={expires:number;promise:Promise<unknown>};
const local=new Map<string,Entry>();
const maxEntries=24;
export async function cachedMapValue<T>(parts:readonly (string|number)[],ttl:number,read:()=>Promise<T>):Promise<T>{
 const key="https://stock-research-radar.jameswaweru377.workers.dev/__internal/chart-map-cache/"+parts.map(v=>encodeURIComponent(String(v))).join("/");
 const existing=local.get(key),now=Date.now();
 if(existing&&existing.expires>now)return existing.promise as Promise<T>;
 const cache=(globalThis.caches as (CacheStorage&{default?:Cache})|undefined)?.default;
 const promise=(async()=>{
  if(cache)try{const hit=await cache.match(key);if(hit)return await hit.json() as T;}catch{}
  const value=await read();
  if(cache)try{await cache.put(key,Response.json(value,{headers:{"Cache-Control":"public, max-age="+ttl}}));}catch{}
  return value;
 })();
 if(local.size>=maxEntries)local.delete(local.keys().next().value!);
 local.set(key,{expires:now+ttl*1000,promise});
 try{return await promise;}catch(error){if(local.get(key)?.promise===promise)local.delete(key);throw error;}
}
