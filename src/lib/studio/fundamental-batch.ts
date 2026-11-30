/** Limit cold-refresh duration without pretending incomplete provider calls succeeded. */
export async function collectBoundedEvidence<T>(symbols: readonly string[], concurrency:number, timeoutMs:number, load:(symbol:string)=>Promise<T>): Promise<Map<string,T>> {
 const collected = new Map<string,T>();
 const deadline = Date.now()+timeoutMs;
 let active=true;
 let timer: ReturnType<typeof setTimeout>|undefined;
 const timeout=new Promise<void>(resolve=>{timer=setTimeout(()=>{active=false;resolve()},timeoutMs)});
 try {
  // A slow issuer must not stall its entire batch. Each worker independently
  // consumes the next item, while the shared SEC limiter remains authoritative.
  let cursor=0;
  const worker=async()=>{
   while(active&&Date.now()<deadline&&cursor<symbols.length){
    const symbol=symbols[cursor++];
    try{
     const result=await load(symbol);
     if(active&&Date.now()<deadline)collected.set(symbol,result);
    }catch{ /* Continue bounded work after an unavailable provider response. */ }
   }
  };
  const work=()=>Promise.all(Array.from({length:Math.min(symbols.length,Math.max(1,Math.floor(concurrency)))},worker));
  await Promise.race([work(),timeout]);
  return new Map(collected);
 } finally {active=false;clearTimeout(timer);}
}
