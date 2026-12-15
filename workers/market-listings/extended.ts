import {enrichSavedRows} from "./enrich";
import {phaseWindow,finishedWindow,rankedOrders,extendedPage,isSnapshotPhase,type ExtendedFile,type ExtendedRow,type SnapshotPhase} from "../../src/lib/market/extended-listings";
import {previousMarketSessionDate} from "../../src/lib/studio/market-session";
import {boundedText,type Env} from "./snapshot";
import {readRegularCatalog,readHead,type SnapshotBucket} from "./store";
import {fetchWithoutRedirect} from "../../src/lib/fetch-without-redirect";
const maxSize=12*1024*1024;
const encoder=new TextEncoder();
const key=(phase:SnapshotPhase,date:string)=>"extended/"+date+"/"+phase+".json";
const latest=(phase:SnapshotPhase)=>"extended/latest/"+phase+".json";
const sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
async function readFile(bucket:SnapshotBucket,path:string):Promise<ExtendedFile|null>{
 const head=await bucket.head(path);if(!head||head.size<1||head.size>maxSize)return null;
 const body=await bucket.get(path,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 if(!body?.arrayBuffer)return null;
 const file=JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as ExtendedFile;
 return file.version===1&&isSnapshotPhase(file.phase)&&Array.isArray(file.rows)&&file.rows.length<=25000?file:null;
}
export async function readAlertSnapshot(bucket:SnapshotBucket,phase:SnapshotPhase,session:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(session))return null;
 const file=await readFile(bucket,key(phase,session));
 if(!file||file.session!==session||file.phase!==phase)return null;
 const {orders,...snapshot}=file;void orders;
 return snapshot;
}
export async function readExtended(bucket:SnapshotBucket,params:URLSearchParams){
 const phase=params.get("mode");if(!isSnapshotPhase(phase))return null;
 if(params.get("meta")==="1"){
  const m=(await bucket.head(latest(phase)))?.customMetadata;
  if(!m?.asOf||!m.session||!m.status)return null;
  return {version:1,phase,session:m.session,source:m.source,asOf:m.asOf,retrievedAt:m.retrievedAt,status:m.status,symbolsWithTrades:Number(m.symbolsWithTrades),total:Number(m.total),coverage:Number(m.coverage),rows:[],page:1,pages:1,matches:0};
 }
 const file=await readFile(bucket,latest(phase));
 if(!file)return null;
 // Join only the saved bounded catalog, never request market-wide provider data here. Older phase files did not store listing metadata.
 if(params.has("kind")||params.has("sector")||params.has("cap")){
  const catalog=await readRegularCatalog(bucket);
  if(!catalog)return null;
  if(catalog){const bySymbol=new Map(catalog.rows.map(row=>[row.symbol,row]));file.rows=file.rows.flatMap(row=>{const known=bySymbol.get(row.symbol);return known?[{...row,etf:known.etf===true,sector:known.sector,marketCap:known.marketCap,sparkline:known.session?.sparkline}]:[]});file.orders=rankedOrders(file.rows);file.sectors=[...new Set(catalog.rows.flatMap(row=>row.sector&&!row.etf?[row.sector]:[]))].sort();}
 }
 return extendedPage(file,params);
}
async function publish(bucket:SnapshotBucket,path:string,file:ExtendedFile){
 const previous=await bucket.head(path);
 if(previous?.customMetadata?.asOf&&previous.customMetadata.asOf>=file.asOf)return;
 const bytes=encoder.encode(JSON.stringify(file));if(bytes.length>maxSize)throw Error("Extended snapshot size limit");
 const stored=await bucket.put(path,bytes,{customMetadata:{asOf:file.asOf,session:file.session,status:file.status,source:file.source,retrievedAt:file.retrievedAt,symbolsWithTrades:String(file.symbolsWithTrades),total:String(file.total),coverage:String(file.coverage)},onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:"*"}});
 if(!stored)throw Error("Concurrent extended snapshot publication");
}
type Bar={t:string;c:number;h:number;l:number;v:number;n:number;vw:number};
type Window=NonNullable<ReturnType<typeof phaseWindow>>;
/** Outside a live extended phase: make sure the after-hours session that followed the latest
 * saved regular close exists, so the tab is never empty on nights and weekends (Google-style
 * "last after-hours price"). At most one build per cron run; skipped once saved. */
export async function backfillExtended(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch,wait=sleep){
 if(phaseWindow(now))return null;
 const session=(await readHead(bucket))?.customMetadata?.session;
 if(!session||!/^\d{4}-\d{2}-\d{2}$/.test(session))return null;
 const window=finishedWindow("after-hours",session,now);if(!window)return null;
 const saved=await bucket.head(key("after-hours",session));
 if(saved?.customMetadata?.asOf&&saved.customMetadata.asOf>=new Date(window.end).toISOString()&&saved.customMetadata.status==="ok")return null;
 return buildExtended(env,bucket,now,fetcher,wait,window);
}
export async function buildExtended(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch,wait=sleep,override?:Window){
 const window=override??phaseWindow(now);if(!window)return null;
 const {phase,session,start,end}=window,asOf=new Date(end).toISOString();
 const existing=await bucket.head(key(phase,session));
 if(existing?.customMetadata?.asOf&&existing.customMetadata.asOf>=asOf){
  const stored=await readFile(bucket,key(phase,session));if(stored)await publish(bucket,latest(phase),stored);
  return null;
 }
 const catalog=await readRegularCatalog(bucket);
 const baseline=phase==="after-hours"?session:previousMarketSessionDate(new Date(session+"T12:00:00Z"));
 if(!catalog||catalog.session!==baseline)throw Error("Correct regular close snapshot unavailable");
 if(!env.ALPACA_API_KEY||!env.ALPACA_API_SECRET)throw Error("Alpaca credentials not configured");
 const listings=[...new Map(catalog.rows.filter(r=>/^[A-Z][A-Z0-9.-]{0,14}$/.test(r.symbol)).map(r=>[r.symbol,r])).values()];
 const source=phase==="overnight"?"Alpaca BOATS":"Alpaca SIP";
 const rows:ExtendedRow[]=[];let requests=0;
 const aggregate=new Map<string,Map<string,Bar>>();
 let unavailable=false;
 async function batch(symbols:string[],from:number,to:number,timeframe:string){
  if(from>=to)return;
  let token="";const seen=new Set<string>();
  do{
   if(++requests>140)throw Error("Extended request budget exceeded");
   if(requests>1)await wait(1000);
   const url=new URL("https://data.alpaca.markets/v2/stocks/bars");
   url.search=new URLSearchParams({symbols:symbols.join(","),feed:phase==="overnight"?"boats":"sip",timeframe,start:new Date(from).toISOString(),end:new Date(to-1).toISOString(),adjustment:"split",limit:"10000",...(token?{page_token:token}:{})}).toString();
   const response=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":env.ALPACA_API_KEY!,"APCA-API-SECRET-KEY":env.ALPACA_API_SECRET!},signal:AbortSignal.timeout(15000)},fetcher);
   if(phase==="overnight"&&requests===1&&response.status===403){await response.body?.cancel();unavailable=true;return;}
   const payload=JSON.parse(await boundedText(response,2_500_000));
   if(!payload.bars||typeof payload.bars!=="object"||Array.isArray(payload.bars))throw Error("Invalid extended bars");
   for(const symbol of symbols){
    const bars:Bar[]=payload.bars[symbol]??[];
    for(const bar of bars){
     const t=Date.parse(bar.t);
     if(t<from||t+(timeframe==="1Hour"?3600000:900000)>to||(t-from)%(timeframe==="1Hour"?3600000:900000)!==0||!Number.isFinite(t)||![bar.c,bar.h,bar.l,bar.v,bar.n,bar.vw].every(Number.isFinite)||bar.c<=0||bar.v<=0||bar.n<=0||bar.vw<=0)continue;
     const list=aggregate.get(symbol)??new Map<string,Bar>();list.set(bar.t,bar);aggregate.set(symbol,list);
    }
   }
   token=payload.next_page_token??"";if(typeof token!=="string"||seen.has(token))throw Error("Invalid pagination token");if(token)seen.add(token);
  }while(token);
 }
 // Whole hourly bars plus 15-minute tail: never include a bucket straddling
 // the 09:30 regular open or the delayed cutoff.
 const hourlyStart=Math.min(end,Math.ceil(start/3600000)*3600000);
 const hourlyEnd=hourlyStart+Math.floor((end-hourlyStart)/3600000)*3600000;
 for(let i=0;i<listings.length;i+=500){
  const symbols=listings.slice(i,i+500).map(r=>r.symbol);
  await batch(symbols,start,hourlyStart,"15Min");if(unavailable)break;
  await batch(symbols,hourlyStart,hourlyEnd,"1Hour");if(unavailable)break;
  await batch(symbols,hourlyEnd,end,"15Min");if(unavailable)break;
 }
 if(!unavailable)for(const listing of listings){
  const bars=[...(aggregate.get(listing.symbol)?.values()??[])].sort((a,b)=>Date.parse(a.t)-Date.parse(b.t));
  if(!bars.length)continue;
  const first=bars[0],last=bars[bars.length-1],regularClose=listing.session?.date===baseline?listing.session.close:null;
  const change=regularClose&&regularClose>0?(last.c/regularClose-1)*100:null;
  rows.push({symbol:listing.symbol,name:listing.name,etf:listing.etf===true,sector:listing.sector,marketCap:listing.marketCap,sparkline:listing.session?.sparkline,price:last.c,high:Math.max(...bars.map(b=>b.h)),low:Math.min(...bars.map(b=>b.l)),volume:bars.reduce((s,b)=>s+b.v,0),dollarVolume:bars.reduce((s,b)=>s+b.v*b.vw,0),trades:bars.reduce((s,b)=>s+b.n,0),firstBar:first.t,lastBar:last.t,regularClose,change,gap:change});
 }
 const enrichment=await enrichSavedRows(rows,{source,asOf,regularRows:catalog.rows,session,env,bucket,now,fetcher,wait,budget:phase==="regular"?0:Math.max(0,140-requests)});
 const marketContext=enrichment.marketContext;requests+=enrichment.requests;
 const file:ExtendedFile={marketContext,sectors:[...new Set(catalog.rows.flatMap(row=>row.sector&&!row.etf?[row.sector]:[]))].sort(),version:1,phase,session,source,asOf,retrievedAt:now.toISOString(),symbolsWithTrades:rows.length,total:listings.length,coverage:listings.length?rows.length/listings.length:0,status:unavailable?"unavailable":"ok",...(unavailable?{reason:"Unavailable on current data plan"}:{}),rows,orders:rankedOrders(rows)};
 // Do not replace a successful observation with a failed or empty build.
 const prior=await readFile(bucket,key(phase,session));
 if(prior?.rows.length&&rows.length<prior.rows.length*.8)throw Error("Extended coverage disappeared");
 await publish(bucket,key(phase,session),file);
 await publish(bucket,latest(phase),file);
 return {requests,phase,session,coverage:file.coverage};
}
