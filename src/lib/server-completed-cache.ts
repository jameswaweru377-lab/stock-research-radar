/** Bounded cache of completed values. Never retain a pending request or a Response.
 * In Workers, request-bound I/O must not be shared across invocations.
 * TTL is supplied by each caller so source-specific success/failure policies stay intact.
 */
export function createCompletedCache<K,V>(maxEntries:number){
 const entries=new Map<K,{until:number;value:V}>();
 // Expired values can be large history arrays. Sweep opportunistically when
 // the earliest deadline is reached, not on every hit and without timers.
 let earliestExpiry=Infinity;
 function pruneExpired(now:number){
  if(now<earliestExpiry)return;
  earliestExpiry=Infinity;
  for(const [key,entry] of entries){
   if(entry.until<=now)entries.delete(key);
   else if(entry.until<earliestExpiry)earliestExpiry=entry.until;
  }
 }
 return {
  get(key:K,now=Date.now()){
   pruneExpired(now);
   const entry=entries.get(key);
   if(entry&&entry.until>now)return entry;
   if(entry)entries.delete(key);
   return undefined;
  },
  set(key:K,value:V,ttlMs:number,now=Date.now()){
   pruneExpired(now);
   entries.delete(key);
   const until=now+ttlMs;
   if(!(until>now))return;
   entries.set(key,{value,until});
   earliestExpiry=Math.min(earliestExpiry,until);
   if(entries.size>maxEntries)entries.delete(entries.keys().next().value!);
  },
  delete(key:K){entries.delete(key);},
  clear(){entries.clear();earliestExpiry=Infinity;},
 };
}
