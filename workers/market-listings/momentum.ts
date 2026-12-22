import {completedSessionCutoff,researchSessions} from "../../src/lib/market/research-calendar";
import type {SnapshotBucket} from "./store";
import {readRegularCatalog} from "./store";
import type {Env} from "./snapshot";
import {momentumMetrics,momentumUniverse,passesMomentum,scoreLeaders,type DailyBar,type MomentumLeadersFile,type MomentumQuality} from "../../src/lib/market/momentum-leaders";
import {fetchSecQuality,type SecQualityFile} from "../../src/lib/market/sec-quality";
import {betaOneYear,type BetaFile} from "../../src/lib/market/beta-one-year";
import {cheapMetrics,cheapUniverse,orderCheap,type CheapFile,type CheapRow} from "../../src/lib/market/cheap-stocks";
import {dipMetrics,isStrong,orderStrongButDown,passesStrongButDown,strongDay,strongWindows,swingsOf,windowReturns,type StrongButDownFile,type StrongButDownRow,type StrongDayRow,type StrongSetFile,type StrongWindowRow} from "../../src/lib/market/strong-but-down";
import {readEwom} from "./ewom";
import {classifyStrongRising,orderStrongRising,profitGrowth,strongRisingMetrics,type StrongRisingCandidate,type StrongRisingFile} from "../../src/lib/market/strong-rising";

const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
const latestKey="momentum/latest.json",strongDownKey="momentum/strong-but-down.json",strongSetKey="momentum/strong-set.json",cheapKey="momentum/cheap-stocks.json",betaKey="momentum/beta-1y.json",strongRisingKey="momentum/strong-rising.json",qualityKey="momentum/sec-quality-v2.json";
const unknownQuality:MomentumQuality={profitable:null,netIncomeTtm:null,revenueGrowth:null,asOf:null};
const source="Alpaca SIP daily bars, split-adjusted (1 year) · universe: completed-session listings, common stocks ≥ $5 with ≥ $10M traded";

const maxSize=12*1024*1024,encoder=new TextEncoder();
async function readJson<T>(bucket:SnapshotBucket,key:string):Promise<T|null>{
 const head=await bucket.head(key);if(!head||head.size<1||head.size>maxSize)return null;
 const body=await bucket.get(key,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 return body?.arrayBuffer?JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as T:null;
}
async function writeJson(bucket:SnapshotBucket,key:string,value:unknown,meta:Record<string,string>){
 const bytes=encoder.encode(JSON.stringify(value));if(bytes.length>maxSize)throw Error("Momentum file size limit");
 const previous=await bucket.head(key),saved=previous?.customMetadata;
 if(meta.session&&saved?.session&&(saved.session>meta.session||
  (saved.session===meta.session&&meta.builtAt&&saved.builtAt&&saved.builtAt>meta.builtAt)))throw Error("Newer momentum data already exists");
 const written=await bucket.put(key,bytes,{customMetadata:meta,onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:"*"}});
 if(!written)throw Error("Momentum write was superseded");
}

/** Weekly SEC profitability cache. Needs SEC_USER_AGENT (descriptive, with contact).
 * Returns the reason when a fresh download fails, so the page can say so. */
async function quality(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch):Promise<{file:SecQualityFile|null;error:string|null}>{
 const cached=await readJson<SecQualityFile>(bucket,qualityKey).catch(()=>null);
 if(cached&&cached.version===4&&now.valueOf()-Date.parse(cached.fetchedAt)<7*86400000)return {file:cached,error:null};
 const agent=env.SEC_USER_AGENT?.trim();
 if(!agent||!/@/.test(agent))return {file:cached,error:null};
 try{const fresh=await fetchSecQuality(agent,fetcher,now,sleep);await writeJson(bucket,qualityKey,fresh,{fetchedAt:fresh.fetchedAt});return {file:fresh,error:null};}
 catch(e){const reason=(e instanceof Error?e.message:"unknown").slice(0,120);console.error("sec quality refresh failed",reason);return {file:cached,error:reason};}
}

/** Streams batches of 200 symbols so only one batch of bars is in memory at a time. */
export async function dailyBars(env:Env,symbols:string[],start:string,end:string,fetcher:typeof fetch,onBatch:(bars:Map<string,DailyBar[]>)=>void){
 const key=env.ALPACA_API_KEY,secret=env.ALPACA_API_SECRET;if(!key||!secret)throw Error("Alpaca not configured");
 let requests=0,seen=0;
 for(let i=0;i<symbols.length;i+=200){
  const batch=symbols.slice(i,i+200),out=new Map<string,DailyBar[]>();let token:string|null=null;
  do{
   const url=new URL("https://data.alpaca.markets/v2/stocks/bars");
   url.search=new URLSearchParams({symbols:batch.join(","),timeframe:"1Day",feed:"sip",adjustment:"split",sort:"asc",limit:"10000",start,end,...(token?{page_token:token}:{})}).toString();
   await sleep(320);requests++;
   const r=await fetcher(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(20000)});
   if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("Alpaca daily bars HTTP "+r.status);}
   const data=await r.json() as {bars?:Record<string,DailyBar[]>;next_page_token?:string|null};
   for(const [s,rows] of Object.entries(data.bars??{})){const list=out.get(s)??[];for(const b of rows)list.push({t:b.t,o:b.o,h:b.h,l:b.l,c:b.c,v:b.v});out.set(s,list);}
   token=data.next_page_token??null;
   if(requests>400)throw Error("Momentum request budget exceeded");
  }while(token);
  seen+=out.size;onBatch(out);
 }
 return {requests,seen};
}

/** A list built without SEC profit data is rebuilt once SEC_USER_AGENT is set,
 * at most once an hour, so adding the setting takes effect the same day. */
export function needsProfitRebuild(env:{SEC_USER_AGENT?:string},meta:Record<string,string>|undefined,now:Date){
 if(meta?.quality==="2"||!/@/.test(env.SEC_USER_AGENT?.trim()??""))return false;
 const built=Date.parse(meta?.builtAt??"");
 return !Number.isFinite(built)||now.valueOf()-built>=3600000;
}

/** Older writers may have saved latest before all the dependent lists were written. */
async function hasCompanionLists(bucket:SnapshotBucket,meta:Record<string,string>){
 if(!meta.builtAt)return false;
 const keys=[strongDownKey,strongSetKey,...(meta.quality==="2"?[strongRisingKey]:[])];
 const heads=await Promise.all(keys.map(key=>bucket.head(key)));
 return heads.every(head=>head&&head.size>0&&head.customMetadata?.session===meta.session&&head.customMetadata?.builtAt===meta.builtAt);
}

export async function momentumPublishedForSession(bucket:SnapshotBucket,session:string){
 const meta=(await bucket.head(latestKey))?.customMetadata;
 return !!meta&&meta.session===session&&await hasCompanionLists(bucket,meta);
}

export function completeLookback(list:DailyBar[],sessions:string[]){
 return sessions.length===253&&list.length>=253&&list.slice(-253).every((bar,i)=>bar.t.slice(0,10)===sessions[i]&&Number.isFinite(Date.parse(bar.t)));
}

/** Once per completed session: rank long-term momentum leaders and save them to R2. */
export async function buildMomentum(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch,force=false){
 const catalog=await readRegularCatalog(bucket);if(!catalog)return null;
 const previous=await bucket.head(latestKey);
 if(!force&&previous?.customMetadata?.session===catalog.session&&!needsProfitRebuild(env,previous.customMetadata,now)&&await hasCompanionLists(bucket,previous.customMetadata))return null;
 const universe=momentumUniverse(catalog.rows);
 const sessionEnd=new Date(Date.parse(catalog.session+"T23:59:00Z")).toISOString();
 const start=new Date(Date.parse(catalog.session+"T00:00:00Z")-380*86400000).toISOString();
 const sessions=researchSessions(start.slice(0,10),catalog.session).slice(-253);
 const cutoff=completedSessionCutoff(new Date(+now-15*60_000).toISOString());
 const ready=!!cutoff&&catalog.session<=cutoff&&sessions.at(-1)===catalog.session;
 const {file:q,error:qualityError}=await quality(env,bucket,now,fetcher);
 const evaluated:{row:(typeof universe)[number];m:NonNullable<ReturnType<typeof momentumMetrics>>;quality:MomentumQuality;avgVolume20:number|null}[]=[];
 const bySymbol=new Map(universe.map(r=>[r.symbol,r]));
 // SPY first: its 200-day trend for the market line, and its closes for each stock's 1-year beta.
 let market:MomentumLeadersFile["market"]=null;const spyByDay=new Map<string,number>(),betas:Record<string,number>={};
 try{await dailyBars(env,["SPY"],start,sessionEnd,fetcher,bars=>{const list=bars.get("SPY")??[],c=list.map(b=>b.c);if(!ready||!completeLookback(list,sessions))return;for(const b of list)spyByDay.set(b.t.slice(0,10),b.c);if(c.length>=220){const avg=(e:number)=>c.slice(e-200,e).reduce((s,x)=>s+x,0)/200,sma200=avg(c.length),before=avg(c.length-20);market={asOf:catalog.session,close:c.at(-1)!,sma200,above:c.at(-1)!>sma200,rising:sma200>before};}});}catch{market=null;}
 // Ranked (monthly quality) scores, for the Strong but down list built from the same bars.
 const ewom=await readEwom(bucket).catch(()=>null),down:StrongButDownRow[]=[],strongSet:string[]=[],strongRows:StrongWindowRow[]=[],strongToday:StrongDayRow[]=[],risingMain:StrongRisingCandidate[]=[],risingTiny:StrongRisingCandidate[]=[];
 const {requests,seen}=await dailyBars(env,universe.map(r=>r.symbol),start,sessionEnd,fetcher,bars=>{
  for(const [symbol,list] of bars){
   const row=bySymbol.get(symbol);if(!row)continue;
   const dip=dipMetrics(list),dipQuality=q?.byTicker[symbol]??unknownQuality,rankedScore=ewom&&Object.hasOwn(ewom.rows,symbol)?ewom.rows[symbol].score:null;
   if(isStrong(row.marketCap,dipQuality,rankedScore)){
    strongSet.push(symbol);
    if(row.session!.change!=null&&Number.isFinite(row.session!.change))strongToday.push({symbol,name:row.name,price:row.session!.close,percentChange:row.session!.change});
    const falls=windowReturns(list.map(b=>b.c));
    // Only companies that fell enough in some window are kept, so the file stays small.
    if(strongWindows.some(w=>falls[w.key]!==null&&falls[w.key]!<=-w.minFall))strongRows.push({symbol,name:row.name,price:row.session!.close,marketCap:row.marketCap!,swings:dip?swingsOf(dip.volatility):null,revenueGrowth:dipQuality.revenueGrowth??null,...falls});
   }
   if(dip&&passesStrongButDown(dip,row.marketCap,dipQuality,rankedScore))down.push({symbol,name:row.name,sector:row.sector??null,price:row.session!.close,change1d:row.session!.change,marketCap:row.marketCap!,
    yearHigh:dip.yearHigh,fromHigh:dip.fromHigh,sma200:dip.sma200,volatility:dip.volatility,swings:swingsOf(dip.volatility),rankedScore:rankedScore!,quality:dipQuality,sparkline:dip.sparkline});
   // Strong and rising (docs/STRONG_AND_RISING_PREREGISTRATION.md); companies under $300M go on a separate watch list.
   const sm=strongRisingMetrics(list),kind=classifyStrongRising(sm,dipQuality,row.marketCap);
   if(kind&&sm)(kind==="main"?risingMain:risingTiny).push({symbol,name:row.name,sector:row.sector??null,price:row.session!.close,change1d:row.session!.change,marketCap:row.marketCap!,
    r1:sm.r1,r3:sm.r3,r6:sm.r6,r12:sm.r12,fromHigh:sm.fromHigh,biggestDrop:sm.biggestDrop,revenueGrowth:dipQuality.revenueGrowth!,
    profitGrowth:profitGrowth(dipQuality.netIncomeTtm,dipQuality.netIncomePrevTtm)!,sparkline:sm.sparkline});
   if(spyByDay.size){const beta=betaOneYear(list,spyByDay);if(beta!==null)betas[symbol]=beta;}
   if(!ready||!completeLookback(list,sessions))continue;
   const m=momentumMetrics(list);if(!m)continue;
   const quality=q?.byTicker[symbol]??unknownQuality;
   const v=list.slice(-20).map(b=>b.v),avgVolume20=v.length===20&&v.every(x=>Number.isFinite(x)&&x>=0)?v.reduce((s,x)=>s+x,0)/20:null;
   if(passesMomentum(m,row.session!.close,quality))evaluated.push({row,m,quality,avgVolume20});
  }
 });
 const scored=scoreLeaders(evaluated).sort((a,b)=>b.score-a.score||a.row.symbol.localeCompare(b.row.symbol)).slice(0,250);
 const file:MomentumLeadersFile={version:1,session:catalog.session,generatedAt:now.toISOString(),universe:universe.length,evaluated:seen,passed:evaluated.length,
  qualitySource:q?q.source+" · quarters "+q.quarters.join(", "):null,qualityError:q?null:qualityError,source,market,
  rows:scored.map(({row,m,quality,score,avgVolume20})=>({symbol:row.symbol,name:row.name,sector:row.sector??null,price:row.session!.close,change1d:row.session!.change,dollarVolume:row.session!.close*row.session!.volume,
   r12:m.r12,r12_1:m.r12_1,r6:m.r6,r3:m.r3,r1:m.r1,fromHigh:m.fromHigh,drawdown6m:m.drawdown6m,upMonths:m.upMonths,smoothness:m.smoothness,volatility:m.volatility,aboveTrend:m.aboveTrend,jumpShare:m.jumpShare==null?null:Math.round(m.jumpShare*100)/100,avgVolume20:avgVolume20==null?null:Math.round(avgVolume20),score,quality,sparkline:m.sparkline.map(x=>Math.round(x*100)/100)}))};
 const downFile:StrongButDownFile={version:1,session:catalog.session,generatedAt:now.toISOString(),evaluated:seen,passed:down.length,
  source:source+(q?" · profit and sales: "+q.source:"")+(ewom?" · Ranked scores of "+ewom.asof:""),rankedAsOf:ewom?.asof??null,rows:orderStrongButDown(down).slice(0,200)};
 await writeJson(bucket,strongDownKey,downFile,{session:catalog.session,builtAt:now.toISOString()});
 await writeJson(bucket,strongSetKey,{version:1,session:catalog.session,generatedAt:now.toISOString(),symbols:strongSet.sort(),rows:strongRows,day:strongDay(strongToday)} satisfies StrongSetFile,{session:catalog.session,builtAt:now.toISOString()});
 if(q)await writeJson(bucket,strongRisingKey,{version:1,session:catalog.session,generatedAt:now.toISOString(),evaluated:seen,passed:risingMain.length,
  source:source+" · profit and sales: "+q.source,rows:orderStrongRising(risingMain).slice(0,150),tiny:orderStrongRising(risingTiny).slice(0,50)} satisfies StrongRisingFile,{session:catalog.session,builtAt:now.toISOString()});
 if(Object.keys(betas).length)await writeJson(bucket,betaKey,{version:1,session:catalog.session,generatedAt:now.toISOString(),source:"Alpaca SIP daily bars, split-adjusted, against SPY (up to 252 daily returns)",bySymbol:betas} satisfies BetaFile,{session:catalog.session}).catch(error=>console.error("beta file failed",error instanceof Error?error.message:"Unknown error"));
 // Publish the completion marker only after the required side lists succeeded.
 await writeJson(bucket,latestKey,file,{session:catalog.session,quality:q?"2":"0",builtAt:now.toISOString()});
 return {session:catalog.session,universe:universe.length,evaluated:seen,passed:evaluated.length,strongButDown:down.length,strongRising:risingMain.length,requests,quality:!!q,betas:Object.keys(betas).length};
}

/** Once per completed session, on a later run than the momentum build (each run has its own CPU budget):
 * cheap, liquid stocks. They sit below the momentum scan's $5 floor, so they need their own price history pass. */
export async function buildCheap(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch){
 const catalog=await readRegularCatalog(bucket);if(!catalog)return null;
 const [momentum,previous]=await Promise.all([bucket.head(latestKey),bucket.head(cheapKey)]);
 if(momentum?.customMetadata?.session!==catalog.session||(previous?.customMetadata?.session===catalog.session&&previous.customMetadata?.cheap==="2"))return null;
 const universe=cheapUniverse(catalog.rows),bySymbol=new Map(universe.map(r=>[r.symbol,r])),cheap:CheapRow[]=[];
 const sessionEnd=new Date(Date.parse(catalog.session+"T23:59:00Z")).toISOString();
 const start=new Date(Date.parse(catalog.session+"T00:00:00Z")-380*86400000).toISOString();
 const {requests,seen}=await dailyBars(env,universe.map(r=>r.symbol),start,sessionEnd,fetcher,bars=>{
  for(const [symbol,list] of bars){
   const row=bySymbol.get(symbol),cm=row&&cheapMetrics(list);
   if(row&&cm)cheap.push({symbol,name:row.name,price:cm.last,change1d:row.session!.change,yearLow:cm.yearLow,yearHigh:cm.yearHigh,fromLow:cm.fromLow,fromHigh:cm.fromHigh,dollarVolume:cm.dollarVolume,nearLow:cm.nearLow});
  }
 });
 await writeJson(bucket,cheapKey,{version:1,session:catalog.session,generatedAt:now.toISOString(),evaluated:seen,rows:orderCheap(cheap)} satisfies CheapFile,{session:catalog.session,builtAt:now.toISOString(),cheap:"2"});
 return {session:catalog.session,universe:universe.length,evaluated:seen,passed:cheap.length,requests};
}

/** Last-four-quarters profit by ticker, kept by the nightly build (refreshed weekly). */
export async function readQuality(bucket:SnapshotBucket){return readJson<SecQualityFile>(bucket,qualityKey);}
export async function readMomentum(bucket:SnapshotBucket){return readJson<MomentumLeadersFile>(bucket,latestKey);}
export async function readBeta(bucket:SnapshotBucket){return readJson<BetaFile>(bucket,betaKey);}
export async function readStrongButDown(bucket:SnapshotBucket){return readJson<StrongButDownFile>(bucket,strongDownKey);}
export async function readStrongSet(bucket:SnapshotBucket){return readJson<StrongSetFile>(bucket,strongSetKey);}
export async function readCheapStocks(bucket:SnapshotBucket){return readJson<CheapFile>(bucket,cheapKey);}
export async function readStrongRising(bucket:SnapshotBucket){return readJson<StrongRisingFile>(bucket,strongRisingKey);}
