/** Fingerprinted raw copies of what a provider sent, so any saved result can be traced back or rebuilt.
 * Each response body is gzipped to raw/<feed>/<run>/<NNN>.json.gz with its SHA-256 (of the bytes as received),
 * the request URL and the fetch time in customMetadata. A manifest lists them once the run succeeds.
 * Request headers (API keys, User-Agent) are never stored. Saving is best effort and never fails the caller. */
export type RawBucket={
 put(key:string,body:Uint8Array,options:{customMetadata?:Record<string,string>;httpMetadata?:{contentType?:string;contentEncoding?:string}}):Promise<unknown>;
 list(options:{prefix:string;delimiter?:string;cursor?:string;limit?:number}):Promise<{objects:{key:string}[];delimitedPrefixes?:string[];truncated:boolean;cursor?:string}>;
 delete(keys:string[]):Promise<unknown>;
};
export type RawFeed="alpaca-sip-daily"|"sec-frames";
export const rawRetentionDays:Record<RawFeed,number>={"alpaca-sip-daily":31,"sec-frames":366};
const MAX_BYTES=32*1024*1024;
const hex=(buffer:ArrayBuffer)=>[...new Uint8Array(buffer)].map(b=>b.toString(16).padStart(2,"0")).join("");
export const sha256Hex=async(bytes:Uint8Array<ArrayBuffer>)=>hex(await crypto.subtle.digest("SHA-256",bytes));
async function gzip(bytes:Uint8Array<ArrayBuffer>):Promise<Uint8Array>{
 return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
}
/** Usable only on a real R2 binding; test doubles without list/delete get no raw copies. */
export function rawBucket(bucket:unknown):RawBucket|null{
 const b=bucket as Partial<RawBucket>|null|undefined;
 return b&&typeof b.put==="function"&&typeof b.list==="function"&&typeof b.delete==="function"?b as RawBucket:null;
}

export type RawEntry={key:string;url:string;sha256:string;bytes:number};
export function createRawArchive(bucket:RawBucket|null,feed:RawFeed,run:string,now:Date){
 const entries:RawEntry[]=[];const fetchedAt=now.toISOString();
 const prefix=`raw/${feed}/${run}/`;
 return {
  entries,
  async add(url:string,bytes:Uint8Array<ArrayBuffer>){
   if(!bucket)return;
   try{
    const key=prefix+String(entries.length+1).padStart(3,"0")+".json.gz",sha256=await sha256Hex(bytes);
    await bucket.put(key,await gzip(bytes),{customMetadata:{sha256,url,fetchedAt},httpMetadata:{contentType:"application/json",contentEncoding:"gzip"}});
    entries.push({key,url,sha256,bytes:bytes.byteLength});
   }catch(error){console.error("raw copy failed",error instanceof Error?error.message:"Unknown error");}
  },
  /** Writes the manifest; call only after the run's result was saved. */
  async finish(){
   if(!bucket||!entries.length)return null;
   try{
    const body=new TextEncoder().encode(JSON.stringify({version:1,feed,run,fetchedAt,files:entries}));
    const sha256=await sha256Hex(body);
    await bucket.put(prefix+"manifest.json",body,{customMetadata:{sha256,fetchedAt},httpMetadata:{contentType:"application/json"}});
    return {prefix,files:entries.length,sha256};
   }catch(error){console.error("raw manifest failed",error instanceof Error?error.message:"Unknown error");return null;}
  },
 };
}
export type RawArchive=ReturnType<typeof createRawArchive>;

/** Wraps fetch so successful responses whose URL passes `keep` are saved before the caller reads them.
 * The caller gets an identical response; one over 32 MiB is refused, as the callers' own limits would. */
export function recordingFetcher(fetcher:typeof fetch,archive:RawArchive,keep:(url:URL)=>boolean):typeof fetch{
 return (async(input:RequestInfo|URL,init?:RequestInit)=>{
  const response=await fetcher(input,init);
  const url=new URL(input instanceof Request?input.url:String(input));
  if(!response.ok||!response.body||!keep(url))return response;
  if(Number(response.headers.get("content-length"))>MAX_BYTES){await response.body.cancel();throw Error("Upstream size limit");}
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES){await reader.cancel();throw Error("Upstream size limit");}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
  await archive.add(url.origin+url.pathname+url.search,bytes);
  const headers=new Headers(response.headers);headers.delete("content-encoding");headers.set("content-length",String(size));
  return new Response(bytes,{status:response.status,statusText:response.statusText,headers});
 }) as typeof fetch;
}

/** Deletes runs older than the feed's retention, at most `maxDeletes` keys per call. Run names start YYYY-MM-DD. */
export async function pruneRaw(bucket:RawBucket|null,feed:RawFeed,now:Date,maxDeletes=1000){
 if(!bucket)return 0;
 const cutoff=new Date(now.valueOf()-rawRetentionDays[feed]*86_400_000).toISOString().slice(0,10),root=`raw/${feed}/`;
 let deleted=0;
 try{
  const runs=await bucket.list({prefix:root,delimiter:"/",limit:1000});
  for(const runPrefix of runs.delimitedPrefixes??[]){
   const run=runPrefix.slice(root.length,-1);
   if(!/^\d{4}-\d{2}-\d{2}/.test(run)||run.slice(0,10)>=cutoff)continue;
   let cursor:string|undefined;
   do{
    const page=await bucket.list({prefix:runPrefix,cursor,limit:Math.min(1000,maxDeletes-deleted)});
    const keys=page.objects.map(o=>o.key);
    if(keys.length){await bucket.delete(keys);deleted+=keys.length;}
    cursor=page.truncated?page.cursor:undefined;
   }while(cursor&&deleted<maxDeletes);
   if(deleted>=maxDeletes)break;
  }
 }catch(error){console.error("raw prune failed",error instanceof Error?error.message:"Unknown error");}
 return deleted;
}
