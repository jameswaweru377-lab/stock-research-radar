/** Reads the 15-year Stooq history kept in the site's R2 bucket (history/v1/index.json + chunk-NN.json.gz). */
export type HistoryRow=readonly (string|number)[];
export type HistoryProvenance={source:string;downloaded:string;sourceSha256:string;builtAt:string;adjustment:string};
export type HistoryIndex={symbols:Record<string,{chunk:string;first:string;last:string;rows:number}>;provenance?:HistoryProvenance};
export type HistoryBucket={get(key:string):Promise<{arrayBuffer():Promise<ArrayBuffer>}|null>};
const PREFIX="history/v1/";
export const PAGE_SIZE=25;

async function readJson<T>(bucket:HistoryBucket,key:string,gzip:boolean):Promise<T>{
 const object=await bucket.get(PREFIX+key);
 if(!object)throw new Error("History file missing: "+key);
 const bytes=await object.arrayBuffer();
 const stream=gzip?new Response(bytes).body!.pipeThrough(new DecompressionStream("gzip")):new Response(bytes).body!;
 return JSON.parse(await new Response(stream).text()) as T;
}
/** Where the stored prices came from, in one line. Stores built before provenance was recorded say so. */
export function storeSource(index:HistoryIndex):string{
 const p=index.provenance;
 const known=p&&typeof p.source==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(p.downloaded)&&/^[0-9a-f]{64}$/.test(p.sourceSha256)&&typeof p.adjustment==="string";
 return known?`${p.source}, downloaded ${p.downloaded}, file SHA-256 ${p.sourceSha256.slice(0,12)}; ${p.adjustment}`
  :"Stooq U.S. daily (personal use only); download date and file fingerprint not recorded; prices appear split- and dividend-adjusted, unlike the live site's split-adjusted returns";
}
export const loadIndex=(bucket:HistoryBucket)=>readJson<HistoryIndex>(bucket,"index.json",false);
/** Returns the requested symbols' bars; reads each needed chunk once. */
export async function loadBars(bucket:HistoryBucket,index:HistoryIndex,symbols:string[]):Promise<Record<string,HistoryRow[]>>{
 const out:Record<string,HistoryRow[]>={};
 for(const chunk of new Set(symbols.map(s=>index.symbols[s]?.chunk).filter(Boolean))){
  const {bars}=await readJson<{bars:Record<string,HistoryRow[]>}>(bucket,chunk,true);
  for(const s of symbols)if(index.symbols[s]?.chunk===chunk&&bars[s])out[s]=bars[s];
 }
 return out;
}
/** Page n (0-based) of the index in symbol order; the chunks hold 50 symbols, so a page sits inside one chunk. */
export function pageSymbols(index:HistoryIndex,page:number){
 const all=Object.keys(index.symbols).sort();
 return {pages:Math.ceil(all.length/PAGE_SIZE),total:all.length,symbols:all.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE)};
}
