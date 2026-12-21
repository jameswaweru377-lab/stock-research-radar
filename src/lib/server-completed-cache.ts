/** Bounded cache of completed values. Never retain a pending request or a Response.
 * In Workers, request-bound I/O must not be shared across invocations.
 * TTL is supplied by each caller so source-specific success/failure policies stay intact.
 */
export function createCompletedCache<K,V>(maxEntries:number){
 const entries=new Map<K,{until:number;value:V}>();
 return {
  get(key:K,now=Date.now()){
   const entry=entries.get(key);
   if(entry&&entry.until>now)return entry;
   if(entry)entries.delete(key);
   return undefined;
  },
  set(key:K,value:V,ttlMs:number,now=Date.now()){
   entries.delete(key);
   entries.set(key,{value,until:now+ttlMs});
   if(entries.size>maxEntries)entries.delete(entries.keys().next().value!);
  },
  delete(key:K){entries.delete(key);},
  clear(){entries.clear();},
 };
}
