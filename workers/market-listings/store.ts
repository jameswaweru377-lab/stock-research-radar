import {gzipSync,gunzipSync} from "node:zlib";
import {MARKET_PAGE_SIZE,pageMarketListings,parseListingSort,defaultListingSort,orderMarketListings,marketsDirectorySort,parseListingFilters,listingFilterParams} from "../../src/lib/market/listing-browser";
import {readTrendCache,savedTrendReturns} from "./screener-trend-cache";
import {isScreenerTrendKey,screenerTrendKeys} from "../../src/lib/studio/market-table-metrics";
import {screenMarket,parseMarketQuery} from "../../src/lib/studio/market-screener";
import type {MarketListing} from "../../src/lib/market/listing-browser";
import type {SnapshotMeta,SnapshotRow,SnapshotSymbolRow,TrendCoverage} from "../../src/lib/market/listing-snapshot";
import type {SecListingAssociation} from "../../src/lib/sec/discovery-catalog-data";
import {screenFundamentals,type SecFundamentalsFile,type TrailingProfit} from "../../src/lib/market/sec-fundamentals";
import {untradable,worthMover} from "../../src/lib/market/tradable";
import {buildPortfolioEvidence} from "./portfolio-snowflake";
import {heldBack} from "../../src/lib/market/sec-data-check";
import {plainTradedFund} from "../../src/lib/market/plain-etf";
const key="market-listings-v1";
const maxObject=16*1024*1024;
const maxMemberBytes=4*1024*1024;
// Minimal structural interface permits deterministic tests without a cloud binding.
type Head={etag:string;size:number;customMetadata?:Record<string,string>};
type Body=Head&{arrayBuffer?:()=>Promise<ArrayBuffer>};
export interface SnapshotBucket{head(key:string):Promise<Head|null>;get(key:string,options:{range:{offset:number;length:number};onlyIf:{etagMatches:string}}):Promise<Body|null>;put(key:string,body:Uint8Array,options:{customMetadata:Record<string,string>;onlyIf:{etagMatches:string}|{etagDoesNotMatch:string}}):Promise<Head|null>}
type Range=[number,number];
type Index={meta:SnapshotMeta;pages:Range[];capPages?:Range[];all:Range|Range[];etfs?:Range;lookup?:Range[];peers?:Record<string,Range>;industries?:Record<string,Range>;movers?:{gainers:Range;losers:Range}};
/** Show same-industry peers only when at least this many other companies share the code. */
export const minIndustryPeers=3;
const shardCount=256;
export const snapshotIndexVersion="10";
function shard(symbol:string){let h=2166136261;for(const c of symbol)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0)%shardCount;}
const symbolPattern=/^[A-Z][A-Z0-9.-]{0,14}$/;
const compress=(data:unknown)=>gzipSync(JSON.stringify(data));
const decompress=<T>(data:ArrayBuffer,maxOutputLength=32*1024*1024)=>JSON.parse(gunzipSync(new Uint8Array(data),{maxOutputLength}).toString("utf8")) as T;
const listing=(row:SnapshotRow)=>{const {screen:_,...rest}=row;void _;return rest;};
export function encodeSnapshot(incoming:SnapshotMeta,all:SnapshotRow[],industriesAt?:string){
 if(incoming.total!==all.length||!all.length)throw Error("Invalid snapshot size");
 // Warrants, rights, preferred shares and notes are never listed.
 const rows=all.filter(row=>!untradable(row.name)),meta={...incoming,total:rows.length,covered:Math.min(incoming.covered,rows.filter(row=>row.session).length)};
 if(!rows.length)throw Error("Invalid snapshot size");
 let offset=0;const data:Uint8Array[]=[];
 const add=(value:unknown):Range=>{const bytes=compress(value),range:Range=[offset,bytes.length];data.push(bytes);offset+=bytes.length;return range;};
 const pages:Range[]=[];for(let i=0;i<rows.length;i+=MARKET_PAGE_SIZE)pages.push(add(rows.slice(i,i+MARKET_PAGE_SIZE).map(listing)));
 // Catalog members are independently compressed, with bounded uncompressed size.
 // Keep them contiguous so even a global search takes one catalog range GET.
 const catalog:Range[]=[];let member:string[]=[],memberBytes=2;
 const flush=()=>{if(!member.length)return;const bytes=gzipSync("["+member.join(",")+"]");catalog.push([offset,bytes.length]);data.push(bytes);offset+=bytes.length;member=[];memberBytes=2;};
 for(const row of rows){
  const encoded=JSON.stringify(row),size=Buffer.byteLength(encoded)+1;
  if(size+2>maxMemberBytes)throw Error("Snapshot row exceeds member size limit");
  if(member.length>=2000||memberBytes+size>maxMemberBytes)flush();
  member.push(encoded);memberBytes+=size;
 }
 flush();
 // Dedicated compact ETF subset, built during publication. Never inflate the full catalog for ETF queries.
 const etfs=add(rows.filter(row=>row.etf===true).map(({symbol,name,exchange,session})=>({symbol,name,exchange,etf:true,session:session?{date:session.date,close:session.close,change:session.change,volume:session.volume,relativeVolume:session.relativeVolume}:undefined} satisfies MarketListing)));
 // Construct during publication, not on a symbol request. Each shard contains
 // at most a fraction of the catalog; the sector-card slice stays at nine.
 const shards=Array.from({length:shardCount},()=>[] as SnapshotSymbolRow[]);
 const sectors=new Map<string,SnapshotSymbolRow[]>(),industries=new Map<string,SnapshotSymbolRow[]>();
 const top=(groups:Map<string,SnapshotSymbolRow[]>,name:string,item:SnapshotSymbolRow,limit=9)=>{const group=groups.get(name)??[];group.push(item);group.sort((a,b)=>b.session!.volume-a.session!.volume||a.symbol.localeCompare(b.symbol));if(group.length>limit)group.pop();groups.set(name,group);};
 for(const row of rows){
  if(!symbolPattern.test(row.symbol))continue;
  const item:SnapshotSymbolRow={...listing(row),monthReturn:row.screen.metrics?.monthReturn??null,...(/^\d{10}$/.test(row.screen.cik)&&row.screen.cik!=="0000000000"?{cik:row.screen.cik}:{})};
  shards[shard(row.symbol)].push(item);
  if(row.sector&&!row.etf&&row.session)top(sectors,row.sector,item);
  if(row.industry&&!row.etf&&row.session)top(industries,row.industry.sic,item,32);
 }
 const lookup=shards.map(add),peers=Object.fromEntries([...sectors].map(([sector,group])=>[sector,add(group)]));
 // Only industries with at least two listed companies can supply a peer.
 const industryPeers=Object.fromEntries([...industries].filter(([,group])=>group.length>1).map(([sic,group])=>[sic,add(group)]));
 const movers={gainers:add(rows.filter(r=>(r.session?.change??0)>0&&worthMover(r)).sort((a,b)=>b.session!.change!-a.session!.change!||a.symbol.localeCompare(b.symbol)).slice(0,20).map(listing)),losers:add(rows.filter(r=>(r.session?.change??0)<0&&worthMover(r)).sort((a,b)=>a.session!.change!-b.session!.change!||a.symbol.localeCompare(b.symbol)).slice(0,20).map(listing))};
 const breadth={session:meta.session,advancing:0,declining:0,unchanged:0};
 for(const row of rows){const change=row.session?.change;if(row.etf||row.session?.date!==meta.session||change==null||!Number.isFinite(change))continue;if(change>0)breadth.advancing++;else if(change<0)breadth.declining++;else breadth.unchanged++;}
 // Append the optional cap index without rewriting volume pages. Old readers still work.
 // Skip the optimization, not publication, if a large generation runs out of room.
 const primaryCount=data.length;
 const capped=orderMarketListings(rows,"",marketsDirectorySort),capPages:Range[]=[];
 for(let i=0;i<capped.length;i+=MARKET_PAGE_SIZE)capPages.push(add(capped.slice(i,i+MARKET_PAGE_SIZE).map(listing)));
 const makeIndex=(caps?:Range[])=>compress({meta:{...meta,breadth,sectors:[...new Set(rows.flatMap(row=>row.sector&&!row.etf?[row.sector]:[]))].sort()},pages,capPages:caps,all:catalog,etfs,lookup,peers,industries:industryPeers,movers} satisfies Index);
 let index=makeIndex(capPages);
 if(index.length>128*1024||index.length+offset>maxObject){data.length=primaryCount;index=makeIndex();}
 const bytes=Buffer.concat([index,...data]);if(bytes.length>maxObject)throw Error("Snapshot exceeds size limit");
 return {bytes,metadata:{session:meta.session,indexBytes:String(index.length),indexVersion:snapshotIndexVersion,generatedAt:meta.generatedAt,total:String(meta.total),covered:String(meta.covered),...(industriesAt?{industriesAt}:{})}};
}
export async function publishSnapshot(bucket:SnapshotBucket,meta:SnapshotMeta,rows:SnapshotRow[],previous:Head|null,industriesAt?:string){
 if(previous?.customMetadata?.session&&(previous.customMetadata.session>meta.session||previous.customMetadata.session===meta.session&&previous.customMetadata.indexVersion===snapshotIndexVersion))return false;
 // One conditional atomic R2 write, no pointer race or partially published generation.
 const {bytes,metadata}=encodeSnapshot(meta,rows,industriesAt);
 return !!await bucket.put(key,bytes,{customMetadata:metadata,onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:"*"}});
}
export const readHead=(bucket:SnapshotBucket)=>bucket.head(key);
async function readRange(bucket:SnapshotBucket,head:Head,offset:number,length:number){
 if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<1||offset+length>head.size||head.size>maxObject)throw Error("Invalid snapshot range");
 const body=await bucket.get(key,{range:{offset,length},onlyIf:{etagMatches:head.etag}});if(!body?.arrayBuffer)throw Error("Snapshot changed while reading");return body.arrayBuffer();
}
/** Read historical single-member gzip arrays without inflating a catalog-sized Buffer. */
async function readLegacyCatalog(bytes:ArrayBuffer,emit:(row:SnapshotRow)=>void,maxCount:number){
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).pipeThrough(new TextDecoderStream("utf-8",{fatal:true}));
 const reader=stream.getReader();
 let state:"start"|"first"|"row"|"separator"|"next"|"done"="start",depth=0,quoted=false,escaped=false,count=0,row="";
 const maxRowChars=4*1024*1024;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   let from=0;
   for(let i=0;i<value.length;i++){
    const char=value[i];
    if(state==="row"){
     if(quoted){if(escaped)escaped=false;else if(char==="\\")escaped=true;else if(char==='"')quoted=false;}
     else if(char==='"')quoted=true;
     else if(char==="{"||char==="[")depth++;
     else if(char==="}"||char==="]"){
      depth--;
      if(depth===0){
       row+=value.slice(from,i+1);
       if(row.length>maxRowChars||++count>maxCount)throw Error("Invalid legacy snapshot row size or count");
       emit(JSON.parse(row) as SnapshotRow);row="";state="separator";
      }
     }
     continue;
    }
    if(/\s/.test(char))continue;
    if(state==="start"&&char==="["){state="first";continue;}
    if((state==="first"||state==="separator")&&char==="]"){state="done";continue;}
    if(state==="separator"&&char===","){state="next";continue;}
    if((state==="first"||state==="next")&&char==="{"){state="row";from=i;depth=1;continue;}
    throw Error("Invalid legacy snapshot array");
   }
   if(state==="row"){row+=value.slice(from);if(row.length>maxRowChars)throw Error("Legacy snapshot row exceeds size limit");}
  }
  if(String(state)!=="done")throw Error("Incomplete legacy snapshot catalog");
  return count;
 }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
}
async function readIndex(bucket:SnapshotBucket,head:Head){
 const indexBytes=Number(head.customMetadata?.indexBytes);if(!Number.isSafeInteger(indexBytes)||indexBytes<1||indexBytes>128*1024)throw Error("Invalid snapshot index");
 const index=decompress<Index>(await readRange(bucket,head,0,indexBytes));const {meta,pages}=index;
 if(meta.version!==1||meta.session!==head.customMetadata?.session||pages.length!==Math.ceil(meta.total/MARKET_PAGE_SIZE))throw Error("Invalid snapshot index");
 const read=<T>(range:Range)=>readRange(bucket,head,indexBytes+range[0],range[1]).then(decompress<T>);
 // Legacy indices contain a single potentially >32 MiB inflated JSON array.
 // Convert it incrementally, without ever creating that Buffer (or a full JSON string).
 async function readCatalog<T>(project:(row:SnapshotRow)=>T):Promise<T[]>{
  const result:T[]=[];
  if(Array.isArray(index.all[0])){
   const catalog=index.all as Range[];
   let end=catalog[0]?.[0];
   if(end===undefined)throw Error("Missing snapshot catalog");
   const start=end;
   for(const [offset,length] of catalog){
    if(offset!==end||!Number.isSafeInteger(length)||length<1)throw Error("Invalid snapshot catalog member");
    end+=length;
   }
   const bytes=await readRange(bucket,head,indexBytes+start,end-start);
   for(const [offset,length] of catalog){
    const member=bytes.slice(offset-start,offset-start+length);
    if(head.customMetadata?.indexVersion==="8"||head.customMetadata?.indexVersion==="9"||head.customMetadata?.indexVersion===snapshotIndexVersion){
     const rows=decompress<SnapshotRow[]>(member,maxMemberBytes);
     if(!Array.isArray(rows)||rows.length>meta.total-result.length)throw Error("Invalid snapshot catalog member");
     for(const row of rows)result.push(project(row));
    }else{
     // v5 used 2,000-row members without a decoded byte cap; stream those too.
     await readLegacyCatalog(member,row=>result.push(project(row)),meta.total-result.length);
    }
   }
  }else if(index.all){
   const range=index.all as Range;
   const bytes=await readRange(bucket,head,indexBytes+range[0],range[1]);
   await readLegacyCatalog(bytes,row=>result.push(project(row)),meta.total);
  }else throw Error("Missing snapshot catalog");
  if(result.length!==meta.total)throw Error("Invalid snapshot catalog row count");
  return result;
 }
 return {index,read,readCatalog};
}
/** Upgrade an existing generation on the scheduled/admin refresh path only.
 * No Alpaca re-download and no request-path catalog inflation. */
export async function upgradeSnapshotIndex(bucket:SnapshotBucket,head:Head){
 const {index,readCatalog}=await readIndex(bucket,head);
 return {meta:index.meta,stored:await publishSnapshot(bucket,index.meta,await readCatalog(row=>row),head,head.customMetadata?.industriesAt)};
}
/** Scheduled/admin repair only. Keep the same completed session and quote generation.
 * Do not fetch SEC catalog again once the snapshot has verified associations. */
export async function repairSnapshotAssociations(bucket:SnapshotBucket,head:Head,load:()=>Promise<SecListingAssociation[]>){
 const {index,readCatalog}=await readIndex(bucket,head);
 if(index.meta.source.includes("SEC associations"))return {meta:index.meta,stored:false};
 const associations=await load();
 if(!associations.length)return {meta:index.meta,stored:false};
 const bySymbol=new Map(associations.map(row=>[row.symbol,row]));
 const rows=await readCatalog(row=>row);
 let attached=0;
 const updated=rows.map(row=>{
  const association=bySymbol.get(row.symbol);
  if(!association||association.exchange.toUpperCase()!==row.exchange.toUpperCase()||!/^\d{10}$/.test(association.cik)||association.cik==="0000000000")return row;
  attached++;return {...row,screen:{...row.screen,cik:association.cik}};
 });
 if(!attached)throw Error("SEC association repair matched no listings");
 const meta={...index.meta,source:"Nasdaq Trader / SEC associations / Alpaca SIP split-adjusted daily"};
 const {bytes,metadata}=encodeSnapshot(meta,updated,head.customMetadata?.industriesAt);
 return {meta,stored:!!await bucket.put(key,bytes,{customMetadata:metadata,onlyIf:{etagMatches:head.etag}})};
}
/** Scheduled/admin only. Copy SEC industry codes onto the published rows of the same
 * session, so Similar companies can match on industry. Skips when already current. */
export async function attachSnapshotIndustries(bucket:SnapshotBucket,head:Head,attach:(rows:SnapshotRow[])=>{rows:SnapshotRow[];changed:number},industriesAt:string){
 if(head.customMetadata?.industriesAt===industriesAt)return {stored:false,changed:0};
 const {index,readCatalog}=await readIndex(bucket,head);
 const {rows,changed}=attach(await readCatalog(row=>row));
 const {bytes,metadata}=encodeSnapshot(index.meta,rows,industriesAt);
 return {stored:!!await bucket.put(key,bytes,{customMetadata:metadata,onlyIf:{etagMatches:head.etag}}),changed};
}
export async function readSnapshot(bucket:SnapshotBucket,params:URLSearchParams,secEnabled=true,fundamentals:SecFundamentalsFile|null=null,betas:Readonly<Record<string,number>>|null=null,trailing:Readonly<Record<string,TrailingProfit>>|null=null){
 const head=await readHead(bucket);if(!head)return null;
 const {index,read,readCatalog}=await readIndex(bucket,head),{pages}=index;
 const meta={...index.meta,sectors:index.meta.sectors??[...new Set([...Object.keys(index.peers??{}),...Object.keys(index.meta.marketContext?.sectors??{})])].sort()};
 if(params.get("mode")==="etfs"){
  if(!index.etfs)return null;
  const rows=await read<MarketListing[]>(index.etfs);
  // Leveraged, inverse and barely traded funds are hidden unless all=1 (they crowd the top of a day's moves).
  const all=params.get("all")==="1",shown=all?rows:rows.filter(plainTradedFund);
  const sort=parseListingSort(params.get("by")??"change",params.get("dir"));
  const result=pageMarketListings(shown,params.get("q")??"",Number(params.get("page")??1),sort);
  return {...meta,etfVersion:1 as const,etfTotal:rows.length,etfHidden:rows.length-shown.length,rows:result.rows,page:result.page,pages:result.pages,matches:result.total};
 }
 if(params.get("mode")==="movers"){
  const side=params.get("side");if(side!=="gainers"&&side!=="losers"||!index.movers)return null;
  const rows=await read<SnapshotSymbolRow[]>(index.movers[side]);return {...meta,rows,page:1,pages:1,matches:rows.length};
 }
 const symbolsParam=params.get("symbols"),peerSymbol=params.get("peer");
 if(symbolsParam!==null||peerSymbol!==null){
  if(symbolsParam!==null&&peerSymbol!==null||!index.lookup||index.lookup.length!==shardCount)return null;
  const symbols=[...new Set((peerSymbol??symbolsParam??"").split(","))];
  if(!symbols.length||symbols.length>30||symbols.some(s=>!symbolPattern.test(s))||peerSymbol!==null&&symbols.length!==1)return null;
  const visible=(row:SnapshotSymbolRow):SnapshotSymbolRow=>{if(secEnabled)return row;const {cik:_,...rest}=row;void _;return rest;};
  const target=new Set(symbols),shards=[...new Set(symbols.map(shard))];
  const rows=(await Promise.all(shards.map(n=>read<SnapshotSymbolRow[]>(index.lookup![n])))).flat().filter(row=>target.has(row.symbol)).map(visible);
  if(params.get("mode")==="portfolio-evidence"){
   if(peerSymbol!==null)return null;
   // Each holding's own industry and the others in its wider group (same first three SIC digits), for small industries.
   const own=new Set(rows.flatMap(row=>row.industry?.sic?[row.industry.sic]:[]));
   const prefixes=new Set([...own].filter(code=>/^\d{4}$/.test(code)).map(code=>code.slice(0,3)));
   const codes=[...new Set([...own,...Object.keys(index.industries??{}).filter(code=>prefixes.has(code.slice(0,3)))])];
   const byIndustry=new Map(await Promise.all(codes.flatMap(code=>{
    const range=index.industries&&Object.hasOwn(index.industries,code)?index.industries[code]:null;
    return range?[read<SnapshotSymbolRow[]>(range).then(group=>[code,group] as const)]:[];
   })));
   return {...meta,lookupVersion:2 as const,rows:[],portfolioEvidence:buildPortfolioEvidence(meta,rows,byIndustry,fundamentals)};
  }
  if(peerSymbol!==null){
   const issuer=rows[0],sic=issuer?.industry?.sic;
   // Same SEC industry code first; the broad sector when the company has no code or too few share it.
   const industryRange=sic&&index.industries&&Object.hasOwn(index.industries,sic)?index.industries[sic]:null;
   const sameIndustry=industryRange?(await read<SnapshotSymbolRow[]>(industryRange)).filter(row=>row.symbol!==peerSymbol).slice(0,8):[];
   if(sameIndustry.length>=minIndustryPeers)return {...meta,lookupVersion:2 as const,rows,peers:sameIndustry.map(visible),peerBasis:"industry" as const,peerIndustry:issuer.industry!.description};
   const range=issuer?.sector&&index.peers&&Object.hasOwn(index.peers,issuer.sector)?index.peers[issuer.sector]:null;
   const peers=range?(await read<SnapshotSymbolRow[]>(range)).filter(row=>row.symbol!==peerSymbol).slice(0,8).map(visible):[];
   return {...meta,lookupVersion:2 as const,rows,peers,...(peers.length?{peerBasis:"sector" as const}:{})};
  }
  return {...meta,lookupVersion:2 as const,rows};
 }
 const q=(params.get("q")??"").trim().slice(0,80);const requested=Number(params.get("page")??1);
 if(params.get("mode")==="history"){
  const raw=Object.fromEntries(params);
  // SEC annual facts join by ticker; multiples use this generation's completed close.
  // Rows the weekly data check judged likely errors are held back from SEC screens.
  let withheld=0;
  const withFundamentals=await readCatalog(r=>{if(!fundamentals)return r.screen;if(heldBack(fundamentals.checks?.[r.symbol])){withheld++;return r.screen;}return {...r.screen,fundamentals:screenFundamentals(fundamentals.byTicker[r.symbol],fundamentals.fiscalYear,r.screen.latestClose,fundamentals.quarter??null,r.screen.name,trailing?.[r.symbol],r.industry?.sic??null)};});
  // One-year beta comes from the nightly momentum job, for its universe only.
  let screen=betas?withFundamentals.map(r=>r.metrics?{...r,metrics:{...r.metrics,beta1y:Object.hasOwn(betas,r.symbol)?betas[r.symbol]:null}}:r):withFundamentals;
  const query=parseMarketQuery(raw);
  let trendCoverage:TrendCoverage|undefined;
  if(query.filters.some(filter=>isScreenerTrendKey(filter.key))){
   const saved=await readTrendCache(bucket).catch(()=>null),file=saved?.session===meta.session?saved:null;
   const ready=!!file&&file.processed===file.total;
   trendCoverage={status:ready?"ready":"pending",total:file?.total??meta.covered,processed:file?.processed??0,available:{},anchors:file?.anchors};
   // Never claim a partial backfill is the complete universe. A same-date result
   // must also match the published completed closing price for that stock.
   const available=trendCoverage.available;
   if(ready&&file){
    for(const key of screenerTrendKeys)available[key]=0;
    screen=screen.map(row=>{
     const trendReturns=savedTrendReturns(file,row.symbol,row.latestClose);
     if(!trendReturns)return row;
     for(const key of screenerTrendKeys)if(trendReturns[key]!==null)available[key]=(available[key]??0)+1;
     return {...row,trendReturns};
    });
   }
  }
  return {...meta,...(trendCoverage?{trendCoverage}:{}),...(fundamentals?{fundamentalsSource:fundamentals.source,fundamentalsFetchedAt:fundamentals.fetchedAt,fundamentalsWithheld:withheld}:{}),table:screenMarket(screen,query)};
 }
 const sort=parseListingSort(params.get("by"),params.get("dir")),custom=sort.key!==defaultListingSort.key||sort.asc!==defaultListingSort.asc;
 const filters=parseListingFilters(Object.fromEntries(params));
 const capPages=sort.key==="marketCap"&&!sort.asc&&index.capPages?.length===pages.length?index.capPages:null;
 if(q||(custom&&!capPages)||Object.keys(listingFilterParams(filters)).length){const rows=await readCatalog(listing);const result=pageMarketListings(rows,q,requested,sort,filters);return {...meta,rows:result.rows,page:result.page,pages:result.pages,matches:result.total,sort};}
 const page=Math.max(1,Math.min(pages.length,Number.isSafeInteger(requested)?requested:1));
 return {...meta,page,pages:pages.length,matches:meta.total,sort,rows:await read<SnapshotRow[]>((capPages??pages)[page-1])};
}

/** Cron only: read the completed regular close and directory from one generation. */
export async function readRegularCatalog(bucket:SnapshotBucket){
 const head=await readHead(bucket);if(!head)return null;
 const {index,readCatalog}=await readIndex(bucket,head);
 return {session:index.meta.session,rows:await readCatalog(row=>row)};
}
