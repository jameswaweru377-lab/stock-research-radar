import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {gzipSync,gunzipSync} from "node:zlib";
import assert from "node:assert/strict";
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
async function existing(file,expected){try{let x=JSON.parse(gunzipSync(await fs.readFile(file)));return x.version===1&&x.symbol===expected.symbol&&x.date===expected.date&&x.feed==="sip"&&x.complete===true&&Array.isArray(x.bars)&&Array.isArray(x.quotes)}catch{return false}}
async function build(dir){assert(headers["APCA-API-KEY-ID"]&&headers["APCA-API-SECRET-KEY"],"ALPACA_API_KEY and ALPACA_API_SECRET unavailable; do not substitute another account");await fs.mkdir(dir,{recursive:true});let lock=path.join(dir,".download.lock");let fd=await fs.open(lock,"wx");try{
 const calendar=await request("https://paper-api.alpaca.markets","/v2/calendar",{start:START,end:END});assert(Array.isArray(calendar)&&calendar.length>900,"Incomplete calendar");
 for(const day of calendar){assert(day.date>=START&&day.date<=END);let start=utc(day.date,day.open),end=utc(day.date,day.close);assert(Number.isFinite(start)&&end>start&&end-start<=390*MINUTE);let boundaries=Array.from({length:(end-start)/MINUTE+1},(_,i)=>start+i*MINUTE);
 for(const symbol of symbols){let file=path.join(dir,day.date,symbol+".json.gz");if(await existing(file,{symbol,date:day.date}))continue;
 let bars=[],sampler=minuteQuotes(boundaries);let count=await pages(symbol,"bars",{start:new Date(start).toISOString(),end:new Date(end-1).toISOString(),timeframe:"1Min",adjustment:"raw",asof:day.date},x=>bars.push(x));
 let qcount=await pages(symbol,"quotes",{start:new Date(start-MAX_AGE).toISOString(),end:new Date(end).toISOString(),asof:day.date},x=>sampler.push(x));let quotes=sampler.finish();let sorted=bars.every((x,i)=>Date.parse(x.t)>=start&&Date.parse(x.t)<end&&(!i||Date.parse(x.t)>Date.parse(bars[i-1].t)));assert(sorted,"Unordered or outside-session bars");await atomic(file,{version:1,feed:"sip",symbol,date:day.date,start,end,complete:true,bars,quotes,rawQuoteCount:qcount});console.log(JSON.stringify({date:day.date,symbol,bars:count,expected:boundaries.length-1,rawQuotes:qcount,knownQuotes:quotes.filter(x=>x.quote).length}));
 }} }finally{await fd.close();await fs.unlink(lock)}}
async function selfTest(){let now=0,delays=[],limit=createLimiter({limit:180,clock:()=>now,wait:async m=>{delays.push(m);now+=m}});for(let i=0;i<181;i++)await limit();assert.deepEqual(delays,[60000]);let t=Date.parse("2022-01-03T14:30:00Z"),q=minuteQuotes([t,t+60000,t+120000]);q.push({t:"2022-01-03T14:29:59.999999999Z",bp:99,ap:101});q.push({t:"2022-01-03T14:30:00.000000001Z",bp:100,ap:102});q.push({t:"2022-01-03T14:30:59Z",bp:101,ap:102});let out=q.finish();assert.equal(out[0].quote.bp,99);assert.equal(out[1].quote.bp,101);assert.equal(out[2].quote,null);assert.equal(executionCost(100,99,101,2),1.2);assert.equal(executionCost(100,99,101,2,true),2.4);assert.equal(new Date(utc("2022-01-03","09:30")).toISOString(),"2022-01-03T14:30:00.000Z");assert.equal(new Date(utc("2022-07-05","09:30")).toISOString(),"2022-07-05T13:30:00.000Z");console.log("PASS: 181st request waits 60s; strictly causal quote; stale quote null; base/stress cost; EST/EDT; "+symbols.length+" manifest symbols")}
if(process.argv.includes("--self-test"))await selfTest();else if(process.argv.includes("--build-cache")){let d=process.argv[process.argv.indexOf("--build-cache")+1];assert(d,"Supply private cache directory");await build(path.resolve(d))}
