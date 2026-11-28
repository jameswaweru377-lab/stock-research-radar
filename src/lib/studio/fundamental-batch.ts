/** Limit cold-refresh duration without pretending incomplete provider calls succeeded. */
export async function collectBoundedEvidence<T>(symbols: readonly string[], concurrency:number, timeoutMs:number, load:(symbol:string)=>Promise<T>): Promise<Map<string,T>> {
 const collected = new Map<string,T>();
 const deadline = Date.now()+timeoutMs;
 let active=true;
 let timer: ReturnType<typeof setTimeout>|undefined;
 const timeout=new Promise<void>(resolve=>{timer=setTimeout(()=>{active=false;resolve()},timeoutMs)});
 try {
  const work=async()=>{
   for (let i=0;active&&Date.now()<deadline&&i<symbols.length;i+=concurrency) {
    await Promise.allSettled(symbols.slice(i,i+concurrency).map(async symbol=>{
      const result=await load(symbol);
      if(active&&Date.now()<deadline)collected.set(symbol,result);
    }));
   }
  };
  await Promise.race([work(),timeout]);
  return new Map(collected);
 } finally {active=false;clearTimeout(timer);}
}
