import {getCloudflareContext} from "@opennextjs/cloudflare";

/**
 * Small, derived SEC annual results saved in the site's own R2 bucket for one day.
 *
 * The app runs OpenNext with no incremental cache configured, so `fetch(..., {cache:"force-cache"})`
 * does not persist SEC responses between requests. Without this, every Snowflake load re-downloads
 * full company-facts files inside a five-second budget, and a large peer that finishes late is lost.
 * Saving only the verified result (never the raw file, a ticker list, or anything about holdings)
 * lets a lookup that finishes after the deadline be ready for the next load.
 */
export type SavedResultBucket={
 get(key:string):Promise<{text():Promise<string>}|null>;
 put(key:string,value:string,options?:{httpMetadata?:{contentType?:string}}):Promise<unknown>;
};
type Background=(work:Promise<unknown>)=>void;
export type SavedResultStore={bucket?:SavedResultBucket;background?:Background};

// v5: health adds cash against debt (v4 three-year growth, v3 20-F and IFRS health); older results are not reused.
const prefix="research/sec-annual-results/v5/";
const maxBytes=16_384;

function defaultStore():SavedResultStore{
 try{
  const context=getCloudflareContext();
  const bucket=(context.env as unknown as {RESEARCH_ARCHIVE?:SavedResultBucket}).RESEARCH_ARCHIVE;
  const ctx=context.ctx as {waitUntil?:(work:Promise<unknown>)=>void}|undefined;
  return {bucket,background:ctx?.waitUntil?work=>ctx.waitUntil!(work):undefined};
 }catch{return {};}
}

// ttm-v2: twelve-month results gained the sales amounts behind growth; older saves lack them.
export function savedResultKey(kind:"value"|"filing"|"ttm",cik:string,symbol:string){
 return /^\d{10}$/.test(cik)&&cik!=="0000000000"&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)?prefix+(kind==="ttm"?"ttm-v2":kind)+"/"+cik+"-"+symbol+".json":null;
}

/**
 * Return the result saved for this exact issuer, symbol and day, or compute it.
 * `compute` returns `undefined` when nothing should be saved (for example SEC contact details are missing).
 * A computed result is saved in the background, so it is kept even when the caller's deadline has passed.
 * Saved values are re-validated with `valid`; anything else is treated as a miss.
 */
export async function savedAnnualResult<T>(kind:"value"|"filing"|"ttm",cik:string,symbol:string,day:string,
 compute:()=>Promise<T|null|undefined>,valid:(value:unknown)=>value is T,store:SavedResultStore=defaultStore()):Promise<T|null>{
 const key=savedResultKey(kind,cik,symbol);
 const {bucket,background}=store;
 if(!key||!bucket||!/^\d{4}-\d{2}-\d{2}$/.test(day))return (await compute())??null;
 try{
  const text=await (await bucket.get(key))?.text();
  if(text&&text.length<=maxBytes){
   const saved:unknown=JSON.parse(text);
   if(saved&&typeof saved==="object"&&!Array.isArray(saved)){
    const {day:savedDay,cik:savedCik,symbol:savedSymbol,result}=saved as Record<string,unknown>;
    if(savedDay===day&&savedCik===cik&&savedSymbol===symbol&&(result===null||valid(result)))return result as T|null;
   }
  }
 }catch{/* A missing or unreadable saved result is a miss, never evidence. */}
 const work=compute().then(async result=>{
  if(result===undefined)return null;
  const body=JSON.stringify({day,cik,symbol,result,savedAt:new Date().toISOString()});
  if(body.length<=maxBytes)await bucket.put(key,body,{httpMetadata:{contentType:"application/json"}}).catch(()=>undefined);
  return result;
 });
 // Keep the save alive after the response; the caller may stop waiting at its deadline.
 background?.(work.catch(()=>undefined));
 return work;
}
