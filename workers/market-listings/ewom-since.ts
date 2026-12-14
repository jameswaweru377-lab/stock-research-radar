import type {SnapshotBucket} from "./store";
import {readRegularCatalog} from "./store";
import type {Env} from "./snapshot";
import {readEwom} from "./ewom";
import {dailyBars} from "./momentum";
import {parseTickers} from "../../src/lib/market/sec-quality";
import {BIG_FALL,emptySince,parseCurrentFeed,priceSince,resultsAfter,type SinceFile} from "../../src/lib/market/ewom-since";

/** What happened to each ranked stock since the monthly ranking date (see src/lib/market/ewom-since.ts).
 * Prices: once per completed session (a few Alpaca batch requests). Results: the SEC latest-8-K feed every run,
 * plus a slow sweep of each company's filings (catches anything the feed missed). Bounded per run. */
const key="ewom/since-v1.json",tickersKey="momentum/sec-tickers-v1.json",day=86400000,maxSize=8*1024*1024;
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
const shift=(iso:string,days:number)=>new Date(Date.parse(iso+"T00:00:00Z")+days*day).toISOString().slice(0,10);

async function readJson<T>(bucket:SnapshotBucket,k:string):Promise<T|null>{
 const head=await bucket.head(k);if(!head||head.size<1||head.size>maxSize)return null;
 const body=await bucket.get(k,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 return body?.arrayBuffer?JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as T:null;
}
async function writeJson(bucket:SnapshotBucket,k:string,value:unknown){
 const bytes=new TextEncoder().encode(JSON.stringify(value));if(bytes.length>maxSize)throw Error("Since file size limit");
 const previous=await bucket.head(k);
 await bucket.put(k,bytes,{customMetadata:{updatedAt:new Date().toISOString()},onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:"*"}});
}
export const readSince=(bucket:SnapshotBucket)=>readJson<SinceFile>(bucket,key).catch(()=>null);

export async function refreshSince(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch,sweepBudget=25){
 const ewom=await readEwom(bucket);if(!ewom)return null;
 const ranked=Object.entries(ewom.rows).filter(([,r])=>r.score!=null).map(([s])=>s).sort();
 let file=await readSince(bucket);
 if(!file||file.version!==1||file.asof!==ewom.asof)file={version:1,asof:ewom.asof,priceSession:null,updatedAt:now.toISOString(),feedAt:null,bySymbol:{}};
 for(const s of ranked)file.bySymbol[s]??=emptySince();
 for(const s of Object.keys(file.bySymbol))if(!ranked.includes(s))delete file.bySymbol[s];
 const stats={prices:0,feed:0,sweep:0,results:0};

 // 1. Prices since the ranking date, once per completed session.
 const session=(await readRegularCatalog(bucket).catch(()=>null))?.session??null;
 if(session&&session>file.asof&&file.priceSession!==session&&env.ALPACA_API_KEY&&env.ALPACA_API_SECRET){
  const seen=new Set<string>();
  const r=await dailyBars(env,ranked,shift(file.asof,-10),session,fetcher,bars=>{for(const [s,rows] of bars){seen.add(s);Object.assign(file!.bySymbol[s],priceSince(file!.asof,rows));}});
  stats.prices=r.requests;if(seen.size)file.priceSession=session;
 }

 // 2. Results releases. Needs SEC_USER_AGENT and the SEC ticker map (cached weekly by the momentum job).
 const agent=env.SEC_USER_AGENT?.trim();
 if(agent&&/@/.test(agent)){
  const headers={"User-Agent":agent,Accept:"application/json, application/atom+xml"};
  let requests=0;
  const get=async(url:string,text=false)=>{if(requests)await sleep(200);requests++;
   const r=await fetcher(url,{headers,redirect:"manual",signal:AbortSignal.timeout(20000)});
   if(!r.ok){await r.body?.cancel().catch(()=>{});return null;}return text?r.text():r.json() as Promise<unknown>;};
  let tickers=await readJson<{fetchedAt:string;map:Record<string,number>}>(bucket,tickersKey).catch(()=>null);
  if(!tickers){const map=parseTickers(await get("https://www.sec.gov/files/company_tickers.json"));if(Object.keys(map).length>=1000)tickers={fetchedAt:now.toISOString(),map};}
  if(tickers){
   const byCik=new Map<number,string>();for(const s of ranked){const c=tickers.map[s];if(c)byCik.set(c,s);}
   const check=async(symbol:string)=>{const cik=tickers!.map[symbol];if(!cik)return;
    const subs=await get(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10,"0")}.json`);
    if(subs){const row=file!.bySymbol[symbol];const before=row.results.length;row.results=resultsAfter(file!.asof,subs).slice(0,4);row.checkedAt=now.toISOString();if(row.results.length>before)stats.results++;}};
   // 2a. Latest 8-Ks: a ranked company that just filed one is re-checked now (the feed may not list items).
   const feed=await get("https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&company=&dateb=&owner=include&start=0&count=100&output=atom",true);
   if(typeof feed==="string"){
    const due=new Map<string,string[]>(),seen=new Set(file.feedSeen??[]);
    for(const e of parseCurrentFeed(feed)){const s=byCik.get(e.cik);if(!s||e.filed<file.asof||!e.accession||seen.has(e.accession))continue;
     if(e.items===null||e.items.includes("2.02"))due.set(s,[...(due.get(s)??[]),e.accession]);else seen.add(e.accession);}
    for(const [s,accessions] of due){if(requests>=sweepBudget+12)break;await check(s);stats.feed++;for(const a of accessions)seen.add(a);}
    file.feedSeen=[...seen].slice(-500);
    file.feedAt=now.toISOString();
   }
   // 2b. Sweep: never checked since this ranking first, then anything not checked for 3 days.
   // Stocks that already fell 10%+ (in a day or since the ranking) come first: a results release is the likely reason.
   const fell=(x:string)=>{const r=file!.bySymbol[x];return (r.change!=null&&r.change<=BIG_FALL)||(!!r.worst&&r.worst.change<=BIG_FALL)?0:1;};
   const order=ranked.filter(s=>tickers!.map[s]).sort((a,b)=>{const ca=file!.bySymbol[a].checkedAt,cb=file!.bySymbol[b].checkedAt;
    return Number(!!ca)-Number(!!cb)||(!ca&&!cb?fell(a)-fell(b):0)||(ca??"").localeCompare(cb??"");});
   for(const s of order){
    if(stats.sweep>=sweepBudget)break;const at=file.bySymbol[s].checkedAt;
    if(at&&now.valueOf()-Date.parse(at)<3*day)break;
    await check(s);stats.sweep++;
   }
  }
 }
 file.updatedAt=now.toISOString();
 await writeJson(bucket,key,file);
 return stats;
}
