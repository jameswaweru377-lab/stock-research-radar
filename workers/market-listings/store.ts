import {gzipSync,gunzipSync} from "node:zlib";
import {MARKET_PAGE_SIZE,pageMarketListings,parseListingSort,defaultListingSort,parseListingFilters,listingFilterParams} from "../../src/lib/market/listing-browser";
import {screenMarket,parseMarketQuery} from "../../src/lib/studio/market-screener";
import type {MarketListing} from "../../src/lib/market/listing-browser";
import type {SnapshotMeta,SnapshotRow,SnapshotSymbolRow} from "../../src/lib/market/listing-snapshot";
import type {SecListingAssociation} from "../../src/lib/sec/discovery-catalog-data";
import {screenFundamentals,type SecFundamentalsFile} from "../../src/lib/market/sec-fundamentals";
import {heldBack} from "../../src/lib/market/sec-data-check";
const key="market-listings-v1";
const maxObject=16*1024*1024;
// Minimal structural interface permits deterministic tests without a cloud binding.
type Head={etag:string;size:number;customMetadata?:Record<string,string>};
type Body=Head&{arrayBuffer?:()=>Promise<ArrayBuffer>};
export interface SnapshotBucket{head(key:string):Promise<Head|null>;get(key:string,options:{range:{offset:number;length:number};onlyIf:{etagMatches:string}}):Promise<Body|null>;put(key:string,body:Uint8Array,options:{customMetadata:Record<string,string>;onlyIf:{etagMatches:string}|{etagDoesNotMatch:string}}):Promise<Head|null>}
type Range=[number,number];
type Index={meta:SnapshotMeta;pages:Range[];all:Range|Range[];etfs?:Range;lookup?:Range[];peers?:Record<string,Range>;industries?:Record<string,Range>;movers?:{gainers:Range;losers:Range}};
/** Show same-industry peers only when at least this many other companies share the code. */
export const minIndustryPeers=3;
const shardCount=256;
export const snapshotIndexVersion="5";
function shard(symbol:string){let h=2166136261;for(const c of symbol)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0)%shardCount;}
const symbolPattern=/^[A-Z][A-Z0-9.-]{0,14}$/;
const compress=(data:unknown)=>gzipSync(JSON.stringify(data));
const maxJson=32*1024*1024;
const decompress=<T>(data:ArrayBuffer,limit=maxJson)=>JSON.parse(gunzipSync(new Uint8Array(data),{maxOutputLength:limit}).toString("utf8")) as T;
// The catalog is stored in chunks so no single unpack nears the limit as rows grow. Older generations kept
// one block that has outgrown it; they are read once with a larger limit so the next publish can rewrite them.
const allChunk=2000,legacyLimit=128*1024*1024;
type Reader=<T>(range:Range,limit?:number)=>Promise<T>;
async function readRows<T>(index:Index,read:Reader,project:(row:SnapshotRow)=>T):Promise<T[]>{
 const chunked=Array.isArray(index.all[0]),ranges=chunked?index.all as Range[]:[index.all as Range],out:T[]=[];
 for(const range of ranges)for(const row of await read<SnapshotRow[]>(range,chunked?maxJson:legacyLimit))out.push(project(row));
 return out;
}
const listing=(row:SnapshotRow)=>{const {screen:_,...rest}=row;void _;return rest;};
export function encodeSnapshot(meta:SnapshotMeta,rows:SnapshotRow[],industriesAt?:string){
 if(meta.total!==rows.length||!rows.length)throw Error("Invalid snapshot size");
 let offset=0;const data:Uint8Array[]=[];
 const add=(value:unknown):Range=>{const bytes=compress(value),range:Range=[offset,bytes.length];data.push(bytes);offset+=bytes.length;return range;};
 const pages:Range[]=[];for(let i=0;i<rows.length;i+=MARKET_PAGE_SIZE)pages.push(add(rows.slice(i,i+MARKET_PAGE_SIZE).map(listing)));
 const all:Range[]=[];for(let i=0;i<rows.length;i+=allChunk)all.push(add(rows.slice(i,i+allChunk)));
 // Dedicated compact ETF subset, built during publication. Never inflate the full catalog for ETF queries.
 const etfs=add(rows.filter(row=>row.etf===true).map(({symbol,name,exchange,session})=>({symbol,name,exchange,etf:true,session:session?{date:session.date,close:session.close,change:session.change,volume:session.volume,relativeVolume:session.relativeVolume}:undefined} satisfies MarketListing)));
 // Construct during publication, not on a symbol request. Each shard contains
 // at most a fraction of the catalog; sector cards contain at most 9 records.
 const shards=Array.from({length:shardCount},()=>[] as SnapshotSymbolRow[]);
 const sectors=new Map<string,SnapshotSymbolRow[]>(),industries=new Map<string,SnapshotSymbolRow[]>();
 const top=(groups:Map<string,SnapshotSymbolRow[]>,name:string,item:SnapshotSymbolRow)=>{const group=groups.get(name)??[];group.push(item);group.sort((a,b)=>b.session!.volume-a.session!.volume||a.symbol.localeCompare(b.symbol));if(group.length>9)group.pop();groups.set(name,group);};
 for(const row of rows){
  if(!symbolPattern.test(row.symbol))continue;
  const item:SnapshotSymbolRow={...listing(row),monthReturn:row.screen.metrics?.monthReturn??null,...(/^\d{10}$/.test(row.screen.cik)&&row.screen.cik!=="0000000000"?{cik:row.screen.cik}:{})};
  shards[shard(row.symbol)].push(item);
  if(row.sector&&!row.etf&&row.session)top(sectors,row.sector,item);
  if(row.industry&&!row.etf&&row.session)top(industries,row.industry.sic,item);
 }
 const lookup=shards.map(add),peers=Object.fromEntries([...sectors].map(([sector,group])=>[sector,add(group)]));
 // Only industries with at least two listed companies can supply a peer.
 const industryPeers=Object.fromEntries([...industries].filter(([,group])=>group.length>1).map(([sic,group])=>[sic,add(group)]));
 const movers={gainers:add(rows.filter(r=>(r.session?.change??0)>0).sort((a,b)=>b.session!.change!-a.session!.change!||a.symbol.localeCompare(b.symbol)).slice(0,20).map(listing)),losers:add(rows.filter(r=>(r.session?.change??0)<0).sort((a,b)=>a.session!.change!-b.session!.change!||a.symbol.localeCompare(b.symbol)).slice(0,20).map(listing))};
 const breadth={session:meta.session,advancing:0,declining:0,unchanged:0};
 for(const row of rows){const change=row.session?.change;if(row.etf||row.session?.date!==meta.session||change==null||!Number.isFinite(change))continue;if(change>0)breadth.advancing++;else if(change<0)breadth.declining++;else breadth.unchanged++;}
 const index=compress({meta:{...meta,breadth,sectors:[...new Set(rows.flatMap(row=>row.sector&&!row.etf?[row.sector]:[]))].sort()},pages,all,etfs,lookup,peers,industries:industryPeers,movers} satisfies Index);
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
async function readIndex(bucket:SnapshotBucket,head:Head){
 const indexBytes=Number(head.customMetadata?.indexBytes);if(!Number.isSafeInteger(indexBytes)||indexBytes<1||indexBytes>128*1024)throw Error("Invalid snapshot index");
 const index=decompress<Index>(await readRange(bucket,head,0,indexBytes));const {meta,pages}=index;
 if(meta.version!==1||meta.session!==head.customMetadata?.session||pages.length!==Math.ceil(meta.total/MARKET_PAGE_SIZE))throw Error("Invalid snapshot index");
 const read:Reader=<T>(range:Range,limit?:number)=>readRange(bucket,head,indexBytes+range[0],range[1]).then(data=>decompress<T>(data,limit));
 return {index,read};
}
/** Upgrade an existing generation on the scheduled/admin refresh path only.
 * No Alpaca re-download and no request-path catalog inflation. */
export async function upgradeSnapshotIndex(bucket:SnapshotBucket,head:Head){
 const {index,read}=await readIndex(bucket,head);
 return {meta:index.meta,stored:await publishSnapshot(bucket,index.meta,await readRows(index,read,row=>row),head)};
}
/** Scheduled/admin repair only. Keep the same completed session and quote generation.
 * Do not fetch SEC catalog again once the snapshot has verified associations. */
export async function repairSnapshotAssociations(bucket:SnapshotBucket,head:Head,load:()=>Promise<SecListingAssociation[]>){
 const {index,read}=await readIndex(bucket,head);
 if(index.meta.source.includes("SEC associations"))return {meta:index.meta,stored:false};
 const associations=await load();
 if(!associations.length)return {meta:index.meta,stored:false};
 const bySymbol=new Map(associations.map(row=>[row.symbol,row]));
 const rows=await readRows(index,read,row=>row);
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
 const {index,read}=await readIndex(bucket,head);
 const {rows,changed}=attach(await readRows(index,read,row=>row));
 const {bytes,metadata}=encodeSnapshot(index.meta,rows,industriesAt);
 return {stored:!!await bucket.put(key,bytes,{customMetadata:metadata,onlyIf:{etagMatches:head.etag}}),changed};
}
export async function readSnapshot(bucket:SnapshotBucket,params:URLSearchParams,secEnabled=true,fundamentals:SecFundamentalsFile|null=null,betas:Readonly<Record<string,number>>|null=null){
 const head=await readHead(bucket);if(!head)return null;
 const {index,read}=await readIndex(bucket,head),{pages}=index;
 const meta={...index.meta,sectors:index.meta.sectors??[...new Set([...Object.keys(index.peers??{}),...Object.keys(index.meta.marketContext?.sectors??{})])].sort()};
 if(params.get("mode")==="etfs"){
  if(!index.etfs)return null;
  const rows=await read<MarketListing[]>(index.etfs);
  const sort=parseListingSort(params.get("by")??"change",params.get("dir"));
  const result=pageMarketListings(rows,params.get("q")??"",Number(params.get("page")??1),sort);
  return {...meta,etfVersion:1 as const,etfTotal:rows.length,rows:result.rows,page:result.page,pages:result.pages,matches:result.total};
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
  const raw=Object.fromEntries(params);const rows=await readRows(index,read,row=>({symbol:row.symbol,screen:row.screen}));
  // SEC annual facts join by ticker; multiples use this generation's completed close.
  // Rows the weekly data check judged likely errors are held back from SEC screens.
  let withheld=0;
  const withFundamentals=fundamentals?rows.map(r=>{if(heldBack(fundamentals.checks?.[r.symbol])){withheld++;return r.screen;}return {...r.screen,fundamentals:screenFundamentals(fundamentals.byTicker[r.symbol],fundamentals.fiscalYear,r.screen.latestClose,fundamentals.quarter??null,r.screen.name)};}):rows.map(r=>r.screen);
  // One-year beta comes from the nightly momentum job, for its universe only.
  const screen=betas?withFundamentals.map(r=>r.metrics?{...r,metrics:{...r.metrics,beta1y:Object.hasOwn(betas,r.symbol)?betas[r.symbol]:null}}:r):withFundamentals;
  return {...meta,...(fundamentals?{fundamentalsSource:fundamentals.source,fundamentalsFetchedAt:fundamentals.fetchedAt,fundamentalsWithheld:withheld}:{}),table:screenMarket(screen,parseMarketQuery(raw))};
 }
 const sort=parseListingSort(params.get("by"),params.get("dir")),custom=sort.key!==defaultListingSort.key||sort.asc!==defaultListingSort.asc;
 const filters=parseListingFilters(Object.fromEntries(params));
 if(q||custom||Object.keys(listingFilterParams(filters)).length){const rows=await readRows(index,read,listing);const result=pageMarketListings(rows,q,requested,sort,filters);return {...meta,rows:result.rows,page:result.page,pages:result.pages,matches:result.total,sort};}
 const page=Math.max(1,Math.min(pages.length,Number.isSafeInteger(requested)?requested:1));
 return {...meta,page,pages:pages.length,matches:meta.total,rows:await read<SnapshotRow[]>(pages[page-1])};
}

/** Cron only: read the completed regular close and directory from one generation. */
export async function readRegularCatalog(bucket:SnapshotBucket){
 const head=await readHead(bucket);if(!head)return null;
 const {index,read}=await readIndex(bucket,head);
 return {session:index.meta.session,rows:await readRows(index,read,row=>row)};
}
