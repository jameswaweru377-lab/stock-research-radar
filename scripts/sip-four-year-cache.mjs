import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {gzipSync,gunzipSync} from "node:zlib";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
const START="2022-01-01", END="2025-12-31", MINUTE=60000, MAX_AGE=5000;
const symbols=JSON.parse(await fs.readFile(new URL("./sip-four-year-symbols.json",import.meta.url),"utf8"));
assert(symbols.length>=150&&new Set(symbols).size===symbols.length);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export function createLimiter({limit=180,windowMs=60000,clock=Date.now,wait=sleep}={}){
 let sent=[];return async()=>{while(true){let now=clock();sent=sent.filter(t=>now-t<windowMs);if(sent.length<limit){sent.push(now);return}await wait(Math.max(1,windowMs-(now-sent[0])))}};
}
// Fractional seconds retained: quote must be strictly BEFORE integer minute boundary.
export function quoteBefore(q,boundary){return Number.isFinite(Date.parse(q.t))&&Date.parse(q.t)<boundary}
export function validQuote(q){return Number.isFinite(q.bp)&&Number.isFinite(q.ap)&&q.bp>0&&q.ap>=q.bp}
export function minuteQuotes(boundaries){
 let cursor=0,last=null,output=[],previous=-Infinity;
 function finish(t){let age=last?t-Date.parse(last.t):Infinity;output.push({t:new Date(t).toISOString(),quote:age<=MAX_AGE?last:null})}
 return {push(q){let t=Date.parse(q.t);if(!Number.isFinite(t)||t<previous)throw Error("Unordered quote stream");previous=t;while(cursor<boundaries.length&&!quoteBefore(q,boundaries[cursor]))finish(boundaries[cursor++]);if(validQuote(q))last={t:q.t,bp:q.bp,ap:q.ap};},finish(){while(cursor<boundaries.length)finish(boundaries[cursor++]);return output;}};
}
export function executionCost(price,bid,ask,atr,stress=false){if(![price,bid,ask,atr].every(Number.isFinite)||price<=0||bid<=0||ask<bid||atr<0)return null;return ((ask-bid)/2+0.1*atr)*(stress?2:1)}
const headers={"APCA-API-KEY-ID":process.env.ALPACA_API_KEY??"","APCA-API-SECRET-KEY":process.env.ALPACA_API_SECRET??""};
const take= createLimiter();
async function request(base,endpoint,params){const url=new URL(endpoint,base);for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));for(let attempt=0;attempt<6;attempt++){await take();let res;try{res=await fetch(url,{headers,signal:AbortSignal.timeout(60000)})}catch(e){if(attempt===5)throw e;await sleep(1000*2**attempt);continue}if(res.ok)return res.json();if(res.status===429||res.status>=500){await sleep(Math.max(1000*2**attempt,Number(res.headers.get("retry-after")||0)*1000||0));continue}throw Error(endpoint+" HTTP "+res.status)}throw Error(endpoint+" retries exhausted")}
async function pages(symbol,kind,params,consume){let token=null,seen=new Set(),n=0;do{let j=await request("https://data.alpaca.markets","/v2/stocks/"+kind,{symbols:symbol,feed:"sip",limit:10000,sort:"asc",...params,...(token?{page_token:token}:{})});let arr=j[kind]?.[symbol]??[];for(let x of arr)consume(x);n+=arr.length;token=j.next_page_token??null;if(token){if(seen.has(token))throw Error("Repeated page token");seen.add(token)}}while(token);return n}
const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"});
function utc(date,clock){let guess=Date.parse(date+"T"+clock+":00Z");for(let i=0;i<3;i++){let p=Object.fromEntries(fmt.formatToParts(new Date(guess)).map(x=>[x.type,x.value]));let actual=Date.parse(p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute+":00Z");guess+=Date.parse(date+"T"+clock+":00Z")-actual}return guess}
async function atomic(file,value){await fs.mkdir(path.dirname(file),{recursive:true});let tmp=file+".tmp";await fs.writeFile(tmp,gzipSync(JSON.stringify(value)));await fs.rename(tmp,file)}
async function existing(file,expected){try{let x=JSON.parse(gunzipSync(await fs.readFile(file)));return x.version===2&&x.symbol===expected.symbol&&x.month===expected.month&&x.feed==="sip"&&x.complete===true&&Array.isArray(x.bars)}catch{return false}}
const months=Array.from({length:48},(_,i)=>{let a=new Date(Date.UTC(2022, i,1)),b=new Date(Date.UTC(2022,i+1,1));return {month:a.toISOString().slice(0,7),start:a.toISOString(),end:new Date(+b-1).toISOString()}});
async function build(dir,spyOnly=false){
 const repo=path.resolve(fileURLToPath(new URL("..",import.meta.url)));assert(dir!==repo&&!dir.startsWith(repo+path.sep),"Cache must be outside repository");
 assert(headers["APCA-API-KEY-ID"]&&headers["APCA-API-SECRET-KEY"],"Set local Alpaca user environment variables");
 const manifest=JSON.parse(await fs.readFile(new URL("./sip-four-year-pit-manifest.json",import.meta.url),"utf8"));assert(manifest.frozen===true,"PIT universe must be frozen before download");
 const universe=spyOnly?["SPY"]:manifest.selection.map(x=>x.symbol);assert(spyOnly||universe.length>=150&&universe.length<=190);
 await fs.mkdir(dir,{recursive:true});let lock=path.join(dir,".download.lock"),fd=await fs.open(lock,"wx");
 let done=0,barCount=0,empty=0,resumed=0,failed=0;
 console.log(JSON.stringify({phase:"bars only",symbols:universe.length,months:48,minimumRequests:universe.length*48,estimatedRequestRange:[universe.length*48,universe.length*48*3],maxRequestsPerMinute:180,quotes:0}));
 try{for(const symbol of universe)for(const m of months){let file=path.join(dir,"bars-v2",symbol,m.month+".json.gz");try{let data;if(await existing(file,{symbol,month:m.month})){data=JSON.parse(gunzipSync(await fs.readFile(file)));resumed++}else{let bars=[];await pages(symbol,"bars",{start:m.start,end:m.end,timeframe:"1Min",adjustment:"raw",asof:"2021-12-31"},x=>bars.push(x));assert(bars.every((x,i)=>Date.parse(x.t)>=Date.parse(m.start)&&Date.parse(x.t)<=Date.parse(m.end)&&(!i||Date.parse(x.t)>Date.parse(bars[i-1].t))),"Invalid bar timestamps");data={version:2,feed:"sip",adjustment:"raw",symbol,month:m.month,complete:true,bars};await atomic(file,data)}done++;barCount+=data.bars.length;if(!data.bars.length)empty++;if(done%100===0)console.log(JSON.stringify({done,barCount,empty,resumed,failed}))}catch(e){failed++;console.error(JSON.stringify({symbol,month:m.month,error:String(e)}))}}}finally{await fd.close();await fs.unlink(lock);console.log(JSON.stringify({coverage:{expected:universe.length*48,complete:done,empty,failed,resumed,bars:barCount,quotes:0}}))}
 if(failed)process.exitCode=1;
}
// Quote requests are deliberately separate from bar download. Only predeclared
// sampling timestamps and simulator-generated fill events are accepted.
export const SPREAD_SAMPLE_SEED="radar-155-spread-v1-20261205";
export function sampleSessions(symbol,year,dates){
 const digest=date=>createHash("sha256").update([SPREAD_SAMPLE_SEED,symbol,year,date].join("|")).digest("hex");
 return [...new Set(dates)].map(date=>({date,hash:digest(date)})).sort((a,b)=>a.hash.localeCompare(b.hash)||a.date.localeCompare(b.date)).slice(0,20).map(x=>x.date).sort();
}
async function quotePlan(dir,eventsFile){
 let manifest=JSON.parse(await fs.readFile(new URL("./sip-four-year-pit-manifest.json",import.meta.url),"utf8"));assert(manifest.frozen===true,"PIT universe must be frozen");
 let universe=new Set(manifest.selection.map(x=>x.symbol));universe.add("SPY");
 let calendar=await request("https://paper-api.alpaca.markets","/v2/calendar",{start:START,end:END});
 let sessions=new Map(calendar.map(d=>[d.date,{start:utc(d.date,d.open),end:utc(d.date,d.close)}]));
 let events=eventsFile?JSON.parse(await fs.readFile(eventsFile,"utf8")):[];
 assert(Array.isArray(events));let planned=new Map();
 function add(symbol,t,kind){assert(universe.has(symbol)&&Number.isFinite(t));let date=new Date(t).toISOString().slice(0,10),session=sessions.get(date);assert(session&&t>=session.start&&t<=session.end,"Quote timestamp outside research session");let key=symbol+"|"+t;let row=planned.get(key)??{symbol,t,kinds:[]};if(!row.kinds.includes(kind))row.kinds.push(kind);planned.set(key,row)}
 let sampled=0;
 for(let year=2022;year<=2025;year++)for(let symbol of manifest.selection.map(x=>x.symbol)){
  let dates=sampleSessions(symbol,year,[...sessions.keys()].filter(d=>d.startsWith(String(year))));
  assert(dates.length===20,"Incomplete trading calendar");
  for(let date of dates){let session=sessions.get(date);for(let t of [session.start+30*MINUTE,session.start+Math.floor((session.end-session.start)/MINUTE/2)*MINUTE,session.end-30*MINUTE]){add(symbol,t,"spread-sample");sampled++}}
 }
 for(let e of events){assert(["entry","exit"].includes(e.kind)&&typeof e.timestamp==="string");add(e.symbol,Date.parse(e.timestamp),e.kind)}
 console.log(JSON.stringify({plannedUniqueTimestamps:planned.size,sampled,seed:SPREAD_SAMPLE_SEED,eventRows:events.length,minRequests:planned.size,minHours:planned.size/180/60,quoteWindowSeconds:5}));
 let file=path.join(dir,"quote-plan.json.gz");await atomic(file,[...planned.values()]); 
}

async function downloadSamples(dir){
 const repo=path.resolve(fileURLToPath(new URL("..",import.meta.url)));assert(dir!==repo&&!dir.startsWith(repo+path.sep),"Private cache only");assert(headers["APCA-API-KEY-ID"]&&headers["APCA-API-SECRET-KEY"],"Missing local credentials");
 await fs.mkdir(dir,{recursive:true});let lock=path.join(dir,".download.lock"),fd=await fs.open(lock,"wx");let done=0,missing=0,started=Date.now(),failed=0;
 try{await quotePlan(dir);let plan=JSON.parse(gunzipSync(await fs.readFile(path.join(dir,"quote-plan.json.gz"))));assert.equal(plan.length,45600);let groups=new Map();for(let x of plan){assert.deepEqual(x.kinds,["spread-sample"]);let a=groups.get(x.symbol)??[];a.push(x);groups.set(x.symbol,a)}
 for(let [symbol,rows] of groups){let file=path.join(dir,"sampled-quotes-v1",symbol+".json.gz"),signature=createHash("sha256").update(JSON.stringify(rows)).digest("hex"),data={version:1,symbol,signature,rows:[]};try{let old=JSON.parse(gunzipSync(await fs.readFile(file)));assert(old.signature===signature&&old.symbol===symbol);data=old}catch(e){if(e.code!=="ENOENT")throw e}
 let seen=new Set(data.rows.map(x=>x.t));done+=seen.size;missing+=data.rows.filter(x=>!x.quote).length;
 for(let x of rows){if(seen.has(x.t))continue;let q=minuteQuotes([x.t]);try{await pages(symbol,"quotes",{start:new Date(x.t-MAX_AGE).toISOString(),end:new Date(x.t).toISOString(),asof:"2021-12-31"},v=>q.push(v));let out=q.finish()[0];data.rows.push({t:x.t,quote:out.quote});await atomic(file,data);done++;if(!out.quote)missing++;if(done%100===0)console.log(JSON.stringify({done,total:plan.length,missing,elapsedSeconds:(Date.now()-started)/1000}))}catch(e){failed++;console.error(JSON.stringify({symbol,t:x.t,error:String(e)}));throw e}}
 console.log(JSON.stringify({symbol,done,total:plan.length,missing}));
 }
 }finally{await fd.close();await fs.unlink(lock);console.log(JSON.stringify({done,missing,failed,expected:45600}))}
}
// Historical annual universe reconstruction; directory is retrospective, including inactive assets.
export function rankAnnualRows(bars){
 let valid=[...new Map(bars.filter(b=>Number.isFinite(b.c)&&b.c>0&&Number.isFinite(b.v)&&b.v>0).map(b=>[b.t.slice(0,10),b])).values()];
 if(valid.length<40)return null;
 let median=a=>{a.sort((x,y)=>x-y);return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2};
 let medianClose=median(valid.map(b=>b.c)),medianDollarVolume=median(valid.map(b=>b.c*b.v));
 return medianClose>5&&medianDollarVolume>=1e8?{medianClose,medianDollarVolume,days:valid.length}:null;
}
async function rollingUniverse(dir){
 assert(headers["APCA-API-KEY-ID"]&&headers["APCA-API-SECRET-KEY"],"Missing local Alpaca variables");
 let catalogFile=path.join(dir,"rolling-catalog.json.gz"),catalog;
 try{catalog=JSON.parse(gunzipSync(await fs.readFile(catalogFile)))}catch{
  let all=[];
  for(let status of ["active","inactive"])for(let exchange of ["NYSE","NASDAQ","AMEX"]){
   let rows=await request("https://paper-api.alpaca.markets","/v2/assets",{status,exchange,asset_class:"us_equity"});
   assert(Array.isArray(rows),"Invalid asset directory");all.push(...rows);
  }
  catalog={retrievedAt:new Date().toISOString(),symbols:[...new Set(all.map(x=>x.symbol).filter(s=>/^[A-Z][A-Z0-9.-]{0,14}$/.test(s)))].sort()};
  assert(catalog.symbols.length>=150);await atomic(catalogFile,catalog);
 }
 let years={};
 for(let year=2017;year<=2025;year++){
  let prior=year-1,start=prior+"-10-01",end=prior+"-12-31",observed=0,missing=0,unresolved=[],rank=[];
  for(let i=0;i<catalog.symbols.length;i+=50){
   let batch=catalog.symbols.slice(i,i+50),file=path.join(dir,"rolling-q4",String(prior),String(i)+".json.gz"),data;
   try{data=JSON.parse(gunzipSync(await fs.readFile(file)));assert(JSON.stringify(data.symbols)===JSON.stringify(batch))}catch{
    try{let token=null,seen=new Set(),bars={};do{let r=await request("https://data.alpaca.markets","/v2/stocks/bars",{symbols:batch.join(","),feed:"sip",timeframe:"1Day",adjustment:"raw",asof:end,start,end,limit:10000,...(token?{page_token:token}:{})});assert(r.bars&&typeof r.bars==="object");for(let [s,a] of Object.entries(r.bars))(bars[s]??=[]).push(...a);token=r.next_page_token??null;if(token){assert(!seen.has(token));seen.add(token)}}while(token); data={symbols:batch,bars};await atomic(file,data)}catch(e){unresolved.push(...batch);console.error(JSON.stringify({year,batch:i,error:String(e)}));continue}
   }
   for(let symbol of batch){let b=data.bars[symbol]??[];if(!b.length){missing++;continue}observed++;let r=rankAnnualRows(b.filter(b=>b.t.slice(0,10)>=start&&b.t.slice(0,10)<=end));if(r)rank.push({symbol,...r})}
  }
  rank.sort((a,b)=>b.medianDollarVolume-a.medianDollarVolume||a.symbol.localeCompare(b.symbol));
  years[year]={priorQ4:{start,end},observed,missing,unresolved,qualifying:rank.length,selection:rank.slice(0,190),frozen:true,complete:unresolved.length===0};
  console.log(JSON.stringify({year,observed,missing,unresolved:unresolved.length,selected:years[year].selection.length}));
  await atomic(path.join(dir,"rolling-universe.json.gz"),{catalogRetrievedAt:catalog.retrievedAt,limitation:"Retrospective directory; provider-omitted historical listings may be missing",years});
 }
}

async function selfTest(){assert.equal(rankAnnualRows(Array.from({length:39},(_,i)=>({t:String(i),c:20,v:10000000}))),null);assert.equal(rankAnnualRows(Array.from({length:40},(_,i)=>({t:String(i).padStart(2,"0"),c:20,v:10000000}))).medianDollarVolume,200000000);let dates=Array.from({length:30},(_,i)=>"2022-01-"+String(i+1).padStart(2,"0"));let sampled=sampleSessions("SPY",2022,dates);assert.equal(sampled.length,20);assert.equal(new Set(sampled).size,20);assert.deepEqual(sampled,sampleSessions("SPY",2022,[...dates].reverse()));assert.notDeepEqual(sampled,sampleSessions("AAPL",2022,dates));console.log("PASS: seeded 20 distinct sessions, independent of input order");let now=0,delays=[],limit=createLimiter({limit:180,clock:()=>now,wait:async m=>{delays.push(m);now+=m}});for(let i=0;i<181;i++)await limit();assert.deepEqual(delays,[60000]);let t=Date.parse("2022-01-03T14:30:00Z"),q=minuteQuotes([t,t+60000,t+120000]);q.push({t:"2022-01-03T14:29:59.999999999Z",bp:99,ap:101});q.push({t:"2022-01-03T14:30:00.000000001Z",bp:100,ap:102});q.push({t:"2022-01-03T14:30:59Z",bp:101,ap:102});let out=q.finish();assert.equal(out[0].quote.bp,99);assert.equal(out[1].quote.bp,101);assert.equal(out[2].quote,null);assert.equal(executionCost(100,99,101,2),1.2);assert.equal(executionCost(100,99,101,2,true),2.4);assert.equal(new Date(utc("2022-01-03","09:30")).toISOString(),"2022-01-03T14:30:00.000Z");assert.equal(new Date(utc("2022-07-05","09:30")).toISOString(),"2022-07-05T13:30:00.000Z");console.log("PASS: 181st request waits 60s; strictly causal quote; stale quote null; base/stress cost; EST/EDT; "+symbols.length+" manifest symbols")}
if(process.argv.includes("--self-test"))await selfTest();else if(process.argv.includes("--download-sampled-quotes")){let d=process.argv[process.argv.indexOf("--download-sampled-quotes")+1];assert(d);await downloadSamples(path.resolve(d))}else if(process.argv.includes("--rolling-universe")){let i=process.argv.indexOf("--rolling-universe");assert(process.argv[i+1]);await rollingUniverse(path.resolve(process.argv[i+1]));}else if(process.argv.includes("--plan-quotes")){let i=process.argv.indexOf("--plan-quotes");assert(process.argv[i+1]);await quotePlan(path.resolve(process.argv[i+1]),process.argv[i+2]);}else if(process.argv.includes("--build-spy")){let d=process.argv[process.argv.indexOf("--build-spy")+1];assert(d,"Supply private cache directory");await build(path.resolve(d),true)}else if(process.argv.includes("--build-cache")){let d=process.argv[process.argv.indexOf("--build-cache")+1];assert(d,"Supply private cache directory");await build(path.resolve(d))}
