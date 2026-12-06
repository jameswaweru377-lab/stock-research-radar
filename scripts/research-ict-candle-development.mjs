import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {runSymbolPool,workerRoot,isMainThread} from "./research-symbol-pool.mjs";
import {compact} from "./research-dashboard-data.mjs";

// Imported modules have their own CLI self-tests, which include holdout fixtures.
// Isolate our flag so this job never executes those unrelated CLI branches.
const selfTest=process.argv.includes("--self-test");
if(selfTest)process.argv.splice(process.argv.indexOf("--self-test"),1);
const {readRawMonth,fillRegularMinutes,adjustBar,canFill,localTime,RESEARCH_EXCLUDED}=await import("./research-cache-reader.mjs");
const {executionCost,createLimiter,minuteQuotes}=await import("./sip-four-year-cache.mjs");
const {deflatedSharpe}=await import("./four-year-validation.mjs");
const START="2022-01-01",END="2023-12-31",N=409,MIN=60000;
const json=async n=>JSON.parse(await fs.readFile(new URL(n,import.meta.url),"utf8"));
const sessions=(await json("./research-trading-calendar.json")).sessions.filter(s=>s.date>=START&&s.date<=END);
const dates=new Map(sessions.map((s,i)=>[s.date,i]));
const months=Array.from({length:24},(_,i)=>new Date(Date.UTC(2022,i,1)).toISOString().slice(0,7));
const ids=["S1","S2","S3"],sides=[1,-1],mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const clock=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
const finite=Number.isFinite;
const hash=s=>createHash("sha256").update(s).digest("hex");
const uniform=s=>parseInt(hash(s).slice(0,12),16)/2**48;
const validPrice=b=>b&&[b.o,b.h,b.l,b.c,b.v].every(finite)&&b.o>0&&b.l>0&&b.h>=b.l&&b.v>=0;
const tr=(b,p)=>Math.max(b.h-b.l,Math.abs(b.h-p),Math.abs(b.l-p));
function priorStats(history,symbol,date){
 if(history.length<15)return null;
 const a=history.map(b=>adjustBar(symbol,b,date).adjusted);
 let atr=0;for(let i=1;i<a.length;i++){let t=tr(a[i],a[i-1].c);atr=i<=14?atr+t/14:(13*atr+t)/14}
 return atr>0?{atr,high:a.at(-1).h,low:a.at(-1).l}:null;
}
function features(rows,seed){
 let v=0,d=0,sum=0,n=0,atr=null,p=seed;
 return rows.map(b=>{
  const before=atr; if(!b)return {vwap:null,atrBefore:null};
  if(finite(p)){let t=tr(b,p);if(n<14){sum+=t;if(++n===14)atr=sum/14}else atr=(13*atr+t)/14}
  p=b.c;v+=b.v;d+=(b.vw??(b.h+b.l+b.c)/3)*b.v;
  return {vwap:v?d/v:null,atrBefore:before};
 });
}
function five(rows){
 let out=[];for(let i=0;i+4<rows.length;i+=5){let a=rows.slice(i,i+5);out.push(a.every(validPrice)&&a.some(canFill)?{o:a[0].o,c:a[4].c,h:Math.max(...a.map(b=>b.h)),l:Math.min(...a.map(b=>b.l)),i:i+4}:null)}return out;
}
function pattern(a,b,c){
 if(!b||!c)return [];
 let body=x=>Math.abs(x.c-x.o),out=[];
 if(b.c<b.o&&c.c>c.o&&c.o<=b.c&&c.c>=b.o&&body(c)>body(b))out.push({dir:1,extreme:Math.min(b.l,c.l),pattern:"bullish-engulfing"});
 if(b.c>b.o&&c.c<c.o&&c.o>=b.c&&c.c<=b.o&&body(c)>body(b))out.push({dir:-1,extreme:Math.max(b.h,c.h),pattern:"bearish-engulfing"});
 if(a&&a.c<a.o&&body(a)>(a.h-a.l)*.5&&body(b)<body(a)*.35&&c.c>c.o&&c.c>=(a.o+a.c)/2)out.push({dir:1,extreme:Math.min(a.l,b.l,c.l),pattern:"morning-star"});
 if(a&&a.c>a.o&&body(a)>(a.h-a.l)*.5&&body(b)<body(a)*.35&&c.c<a.o&&c.c<=(a.o+a.c)/2)out.push({dir:-1,extreme:Math.max(a.h,b.h,c.h),pattern:"evening-star"});
 return out;
}
function signals(rows,f,stats,pre,deadline){
 let out={S1:[],S2:[],S3:[]},sweep={1:null,[-1]:null},gaps=[];
 const pad=.05*stats.atr,add=(id,i,dir,stop,meta)=>{if(i+1<deadline)out[id].push({i:i+1,dir,stop,...meta})};
 for(let i=15;i<rows.length&&i<=120;i++){let b=rows[i];if(!b)continue;
  // 09:45–11:30 bar timestamps, confirmation no later than 11:30.
  for(let dir of sides){let k=sweep[dir],level=dir===1?stats.low:stats.high;
   if(k&&i-k.start>5)k=null;
   if(canFill(b)&&(dir===1?b.l<=level-pad:b.h>=level+pad)){let e=dir===1?b.l:b.h;k=k?{...k,extreme:dir===1?Math.min(k.extreme,e):Math.max(k.extreme,e)}:{start:i,extreme:e}}
   if(k&&canFill(b)&&(dir===1?b.c>level:b.c<level)){add("S1",i,dir,k.extreme-dir*pad,{pattern:"liquidity-sweep"});k=null}
   sweep[dir]=k;
  }
 }
 let b5=five(rows),opening=rows.slice(0,15),openRange=opening.length===15&&opening.every(validPrice)&&opening.some(canFill)?{low:Math.min(...opening.map(b=>b.l)),high:Math.max(...opening.map(b=>b.h))}:null;
 for(let j=2;j<b5.length;j++){let a=b5[j-2],b=b5[j-1],c=b5[j];if(!c)continue;
  let elapsed=c.i+1;if(elapsed<15||c.i+1>=deadline)continue;
  if(elapsed<=270){
   gaps=gaps.filter(g=>j-g.j<=6);
   for(let g of gaps){if(c.l<=g.mid&&c.h>=g.mid){add("S2",c.i,g.dir,g.edge-g.dir*pad,{pattern:"fair-value-gap",gapMid:g.mid});g.used=true}}
   gaps=gaps.filter(g=>!g.used);
   let vwap=f[c.i].vwap;
   if(a&&b&&finite(vwap)){if(a.h<c.l&&c.c>vwap)gaps.push({j,dir:1,mid:(a.h+c.l)/2,edge:a.h});if(a.l>c.h&&c.c<vwap)gaps.push({j,dir:-1,mid:(a.l+c.h)/2,edge:a.l})}
  }
  for(let p of pattern(a,b,c)){
   let levels=p.dir===1?[stats.low,pre?.low,openRange?.low]:[stats.high,pre?.high,openRange?.high];
   if(levels.some(x=>finite(x)&&Math.abs(p.extreme-x)<=.25*stats.atr))add("S3",c.i,p.dir,p.extreme-p.dir*pad,{pattern:p.pattern});
  }
 }
 return out;
}
function simulate(rows,f,s,id,deadline){
 let b=rows[s.i];if(!canFill(b))return {status:"no-entry-fill"};
 let price=b.o,risk=s.dir*(price-s.stop);if(!(risk>0))return {status:"invalid-stop"};
 let target=price+s.dir*2*risk,end=Math.min(deadline,id==="S1"?deadline:s.i+60);
 const finish=(j,p,status)=>({status,entry:b.t,exit:rows[j].t,entryPrice:price,exitPrice:p,risk,stop:s.stop,target,gross:100*s.dir*(p-price)/price,r:s.dir*(p-price)/risk,entryATR:f[s.i].atrBefore,exitATR:f[j].atrBefore});
 for(let j=s.i;j<=end;j++){let x=rows[j];if(j===end)return canFill(x)?finish(j,x.o,end===deadline?"session-flat":"time"): {status:"unresolved",entry:b.t,entryPrice:price,risk};
  if(!canFill(x))continue;
  if(s.dir===1?x.l<=s.stop:x.h>=s.stop)return finish(j,s.dir===1?Math.min(x.o,s.stop):Math.max(x.o,s.stop),"stop");
  if(s.dir===1?x.h>=target:x.l<=target)return finish(j,s.dir===1?Math.max(x.o,target):Math.min(x.o,target),"target");
 }
 return {status:"unresolved",entry:b.t,entryPrice:price,risk};
}
function evaluateDay(rows,stats,pre,seed,symbol,date,deadline){
 let f=features(rows,seed),all=signals(rows,f,stats,pre,deadline),out=[];
 for(let id of ids){
  let candidates=all[id].sort((a,b)=>a.i-b.i);
  for(let s of candidates){
   // Opposite signals at the same decision time are ambiguous.
   if(candidates.some(x=>x.i===s.i&&x.dir!==s.dir))continue;
   let r=simulate(rows,f,s,id,deadline);
   if(!r.entry)continue;
   let last=Math.min(deadline-1,id==="S1"?121:id==="S2"?270:deadline-1),step=id==="S1"?1:5,choices=[];
   for(let i=s.i;i<=last;i+=step)choices.push(i);
   let i=choices[Math.floor(uniform("ict-v1|"+symbol+"|"+date+"|"+id)*choices.length)];
   let control=canFill(rows[i])?simulate(rows,f,{i,dir:s.dir,stop:rows[i].o-s.dir*r.risk},id,deadline):{status:"no-entry-fill"};
   out.push({strategy:id,side:s.dir===1?"long":"short",symbol,date,pattern:s.pattern,signalAt:rows[s.i-1].t,...r,random:control});break;
  }
 }
 return out;
}
async function processSymbol(root,symbol){
 let history=[],previous=-2,output=[],coverage={months:0,missingMonths:[],days:0,missingDays:0,warmupDays:0,synthetic:0};
 for(let month of months){
  let data;try{data=await readRawMonth(path.join(root,"bars-v2",symbol,month+".json.gz"),symbol,month)}catch(e){if(e.code!=="ENOENT")throw e;coverage.missingMonths.push(month);history=[];previous=-2;continue}
  coverage.months++;let days=new Map();
  for(let b of data.bars){let t=localTime(b.t);if(t.date.slice(0,7)!==month||t.date<START||t.date>END)continue;if(t.second!=="00"||!dates.has(t.date)||!validPrice(b))continue;let d=days.get(t.date)??{regular:[],pre:[]};let session=sessions[dates.get(t.date)];if(t.clock>=session.open&&t.clock<session.close)d.regular.push(b);else if(t.clock>="04:00"&&t.clock<session.open)d.pre.push(b);days.set(t.date,d)}
  for(let session of sessions.filter(s=>s.date.startsWith(month))){
   let date=session.date,ix=dates.get(date),d=days.get(date);
   if(ix!==previous+1)history=[];previous=ix;
   if(!d?.regular.length){history=[];coverage.missingDays++;continue}
   d.regular.sort((a,b)=>Date.parse(a.t)-Date.parse(b.t));let prior=history.at(-1),seed=prior?adjustBar(symbol,prior,date).adjusted.c:null;
   let filled=fillRegularMinutes(d.regular,session,seed),rows=Array(filled.bars.length+filled.unseeded).fill(null);for(let [i,b] of filled.bars.entries())rows[i+filled.unseeded]=b;
   coverage.days++;coverage.synthetic+=filled.synthetic;
   let stats=priorStats(history,symbol,date),pre=d.pre.length?{low:Math.min(...d.pre.map(x=>x.l)),high:Math.max(...d.pre.map(x=>x.h))}:null;
   let deadline=Math.min(385,clock(session.close)-clock(session.open)-5);
   if(stats)output.push(...evaluateDay(rows,stats,pre,seed,symbol,date,deadline));else coverage.warmupDays++;
   // Daily observations are split-adjusted only when used on later dates.
   let real=d.regular;history.push({t:real.at(-1).t,h:Math.max(...real.map(b=>b.h)),l:Math.min(...real.map(b=>b.l)),c:real.at(-1).c});
  }
 }
 return {symbol,coverage,output};
}
const qkey=(symbol,t)=>symbol+"|"+new Date(t).toISOString();
function withCost(r,symbol,quotes){
 if(!finite(r.gross))return {...r,net:null,stress:null,netR:null};
 let a=quotes.get(qkey(symbol,r.entry)),b=quotes.get(qkey(symbol,r.exit));
 let c1=executionCost(r.entryPrice,a?.bp,a?.ap,r.entryATR),c2=executionCost(r.exitPrice,b?.bp,b?.ap,r.exitATR);
 if(c1===null||c2===null)return {...r,net:null,stress:null,netR:null};
 let pct=100*(c1+c2)/r.entryPrice;
 return {...r,net:r.gross-pct,stress:r.gross-2*pct,netR:r.r-(c1+c2)/r.risk,costPct:pct};
}
function pf(a){let g=a.reduce((s,x)=>s+Math.max(0,x),0),l=a.reduce((s,x)=>s+Math.max(0,-x),0);return l?g/l:null}
function metrics(rows,key){let a=rows.map(x=>x[key]).filter(finite);return {n:a.length,mean:mean(a),pf:pf(a),winRate:a.length?a.filter(x=>x>0).length/a.length:null}}
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function ci(rows,key){
 let map=new Map();for(let r of rows){let v=key==="excess"?(finite(r.net)&&finite(r.random.net)?r.net-r.random.net:null):r[key];if(!finite(v))continue;let a=map.get(r.date)??{sum:0,n:0};a.sum+=v;a.n++;map.set(r.date,a)}
 let a=[...map].sort((x,y)=>x[0].localeCompare(y[0])).map(x=>x[1]);if(a.length<60)return null;
 let random=rng(1552026),dist=[],draws=10000,block=5;
 for(let d=0;d<draws;d++){let sum=0,n=0,k=0;while(k<a.length){let i=Math.floor(random()*(a.length-block+1));for(let j=0;j<block&&k<a.length;j++,k++){sum+=a[i+j].sum;n+=a[i+j].n}}dist.push(sum/n)}
 dist.sort((a,b)=>a-b);let q=p=>dist[Math.floor((draws-1)*p)];return {dates:a.length,ordinary:[q(.025),q(.975)],corrected:[q(.025/12),q(1-.025/12)],tests:12,draws,block};
}
function report(rows){
 let closed=rows.filter(r=>finite(r.gross)),net=closed.filter(r=>finite(r.net)),pairs=net.filter(r=>finite(r.random.net)),gross=metrics(closed,"gross"),base=metrics(net,"net"),stress=metrics(net,"stress"),netCI=ci(net,"net"),randomCI=ci(pairs,"excess"),dateCount=new Set(net.map(x=>x.date)).size,symbolCount=new Set(net.map(x=>x.symbol)).size;
 let checks={costCoverage:net.length===rows.length&&rows.length>0,netPF:base.pf!==null&&base.pf>=1.2,positiveCorrectedCI:!!netCI&&netCI.corrected[0]>0,n:net.length>=300,dates:dateCount>=60,symbols:symbolCount>=50,beatsRandom:pairs.length>=300&&new Set(pairs.map(x=>x.date)).size>=60&&new Set(pairs.map(x=>x.symbol)).size>=50&&!!randomCI&&randomCI.corrected[0]>0};
 let dayMap=new Map();for(let x of net){let a=dayMap.get(x.date)??[];a.push(x.net/100);dayMap.set(x.date,a)}
 let daily=sessions.map(s=>mean(dayMap.get(s.date)??[])??0),dailyMean=mean(daily),sd=Math.sqrt(mean(daily.map(x=>(x-dailyMean)**2)));
 return {n:closed.length,signals:rows.length,unresolved:rows.length-closed.length,dates:new Set(closed.map(x=>x.date)).size,symbols:new Set(closed.map(x=>x.symbol)).size,netDates:dateCount,netSymbols:symbolCount,gross,net:base,stress,avgR:mean(closed.map(x=>x.r)),avgNetR:mean(net.map(x=>x.netR)),pctStopped:closed.length?100*closed.filter(x=>x.status==="stop").length/closed.length:null,netCI,random:{paired:pairs.length,unpaired:net.length-pairs.length,candidate:metrics(pairs,"net"),control:metrics(pairs.map(x=>x.random),"net"),gross:metrics(closed.map(x=>x.random),"gross"),excessCI:randomCI},dailySharpe:net.length===rows.length&&sd>0?dailyMean/sd:null,daily,checks,qualifies:Object.values(checks).every(Boolean)};
}
async function loadQuotes(root,symbols){
 let map=new Map();for(let symbol of symbols){let dir=path.join(root,"ict-development-quotes-v1",symbol),files;try{files=await fs.readdir(dir)}catch(e){if(e.code==="ENOENT")continue;throw e}
  for(let name of files){if(!/^202[23]-\d\d-\d\d\.json$/.test(name))continue;let date=name.slice(0,10);assert(dates.has(date));let rows=JSON.parse(await fs.readFile(path.join(dir,name),"utf8"));for(let x of rows){assert(localTime(x.t).date===date);if(x.quote&&Date.parse(x.quote.t)<Date.parse(x.t)&&Date.parse(x.t)-Date.parse(x.quote.t)<=5000&&x.quote.bp>0&&x.quote.ap>=x.quote.bp)map.set(qkey(symbol,x.t),x.quote)}}
 }return map;
}
async function atomic(file,value){let tmp=file+".tmp-"+process.pid;await fs.writeFile(tmp,JSON.stringify(value));await fs.rename(tmp,file)}
async function downloadQuotes(root){
 let events=JSON.parse(await fs.readFile(path.join(root,"development-ict-candle-events.json"),"utf8")),groups=new Map();let manifest=await json("./sip-four-year-pit-manifest.json"),universe=new Set(manifest.selection.map(x=>x.symbol).filter(s=>!RESEARCH_EXCLUDED.has(s)&&s!=="SPY"));
 for(let r of events){assert(dates.has(r.date)&&universe.has(r.symbol));for(let x of [r,r.random])if(finite(x.gross))for(let t of [x.entry,x.exit]){let local=localTime(t),session=sessions[dates.get(r.date)];assert(local.date===r.date&&local.clock>=session.open&&local.clock<session.close&&local.second==="00");let key=r.symbol+"|"+r.date,a=groups.get(key)??new Set();a.add(new Date(t).toISOString());groups.set(key,a)}}
 let count=[...groups.values()].reduce((n,a)=>n+a.size,0);console.log(JSON.stringify({phase:"development-only exact minute-boundary quotes",timestamps:count,minimumRequests:count,minimumHours:count/10800,maxRequestsPerMinute:180}));
 assert(process.env.ALPACA_API_KEY&&process.env.ALPACA_API_SECRET,"Set existing Alpaca environment variables, never in chat");
 const take=createLimiter(),headers={"APCA-API-KEY-ID":process.env.ALPACA_API_KEY,"APCA-API-SECRET-KEY":process.env.ALPACA_API_SECRET};let done=0,missing=0;
 for(let [key,ts] of groups){let [symbol,date]=key.split("|");assert(/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol));let dir=path.join(root,"ict-development-quotes-v1",symbol),file=path.join(dir,date+".json");await fs.mkdir(dir,{recursive:true});let old=[];try{old=JSON.parse(await fs.readFile(file,"utf8"))}catch(e){if(e.code!=="ENOENT")throw e}let seen=new Set(old.map(x=>x.t));
  for(let t of [...ts].sort()){if(seen.has(t)){done++;continue}let boundary=Date.parse(t),q=minuteQuotes([boundary]),token=null,tokens=new Set();
   do{let u=new URL("https://data.alpaca.markets/v2/stocks/quotes");for(let [k,v] of Object.entries({symbols:symbol,feed:"sip",start:new Date(boundary-5000).toISOString(),end:t,asof:"2021-12-31",limit:10000,sort:"asc",...(token?{page_token:token}:{})}))u.searchParams.set(k,v);let response;
    for(let attempt=0;attempt<6;attempt++){await take();response=await fetch(u,{headers,signal:AbortSignal.timeout(60000)});if(response.ok)break;if(response.status!==429&&response.status<500)throw Error("SIP quote HTTP "+response.status);await new Promise(r=>setTimeout(r,Math.max(1000*2**attempt,Number(response.headers.get("retry-after")||0)*1000||0)))}
    assert(response.ok,"Quote request retries exhausted");let data=await response.json();for(let x of data.quotes?.[symbol]??[])q.push(x);token=data.next_page_token??null;if(token){assert(!tokens.has(token));tokens.add(token)}
   }while(token);
   let row=q.finish()[0];old.push(row);await atomic(file,old);done++;if(!row.quote)missing++;if(done%100===0)console.log(JSON.stringify({done,total:count,missing}));
  }
 }console.log(JSON.stringify({done,total:count,newMissingQuotes:missing}));
}
// Keep display-only calculations out of the research gate. One compact atomic
// snapshot every five seconds; checkpoints remain the source of truth.
async function dashboardProgress(root,symbols){
 const dir=path.join(root,"runs","research-ict-candle-development");
 await fs.mkdir(dir,{recursive:true});const file=path.join(dir,"progress.json");
 const started=Date.now(),series=[],costed=new Map();let quotes=new Map(),state={total:symbols.length,done:0,resumed:0,active:[],results:new Map()},phase="loading",error=null,finished=null,writing=Promise.resolve();
 const snapshot=()=>{
  const now=Date.now();for(const [symbol,p] of state.results)if(!costed.has(symbol))costed.set(symbol,p.output.map(r=>({...r,...withCost(r,symbol,quotes),random:withCost(r.random,symbol,quotes)})));
  const previous=series.at(-1);if(!previous||previous.done!==state.done)series.push({time:now,done:state.done});while(series.length>2&&series[1].time<now-120000)series.shift();
  const first=series[0],last=series.at(-1),rate=last&&first&&last.time>first.time?(last.done-first.done)/Math.max(now-first.time,1):0;
  const view={version:1,phase,startedAt:started,updatedAt:now,elapsedSeconds:Math.floor((now-started)/1000),etaSeconds:state.done===state.total?0:rate>0?Math.ceil((state.total-state.done)/rate/1000):null,total:state.total,done:state.done,resumed:state.resumed,active:state.active,error,...compact(finished?.events??[...costed.values()].flat(),finished?.summary??null)};
  writing=writing.catch(()=>{}).then(()=>atomic(file,view));return writing;
 };
 await snapshot();
 const timer=setInterval(()=>{snapshot().catch(e=>console.warn("Dashboard progress:",e.message))},5000);
 try{quotes=await loadQuotes(root,symbols);phase="running"}catch(e){clearInterval(timer);phase="failed";error=String(e.message??e);await snapshot();throw e}
 return {onProgress:p=>{state=p;if(series.length===1&&p.resumed){series[0]={time:Date.now(),done:p.resumed}}},async finish(events,summary){clearInterval(timer);phase="complete";finished={events,summary};state.active=[];await snapshot()},async fail(e){clearInterval(timer);phase="failed";error=String(e.message??e);state.active=[];await snapshot()}};
}
function assertRoot(root){assert(root,"Supply private cache root");let p=path.resolve(root),repo=path.resolve(fileURLToPath(new URL("..",import.meta.url)));assert(p!==repo&&!p.startsWith(repo+path.sep),"Cache must be outside repo");return p}
if(selfTest){
 let bar=(i,o=100,h=101,l=99,c=100,v=10)=>({t:new Date(Date.parse("2022-01-03T14:30:00Z")+i*MIN).toISOString(),o,h,l,c,v});
 let rows=Array.from({length:390},(_,i)=>bar(i)),f=features(rows,100);
 rows[15]=bar(15,100,103,99,100);let s=signals(rows,f,{atr:10,high:102,low:98},null,385);assert.equal(s.S1[0].i,16);assert.equal(s.S1[0].dir,-1);assert.equal(s.S1[0].stop,103.5);
 rows[16]=bar(16,100,104,92,99);let r=simulate(rows,f,s.S1[0],"S1",385);assert.equal(r.status,"stop");assert.equal(r.gross,-3.5);
 rows[16].synthetic=true;assert.equal(simulate(rows,f,s.S1[0],"S1",385).status,"no-entry-fill");delete rows[16].synthetic;
 assert.equal(pattern(null,{o:102,c:100,h:103,l:99},{o:99,c:103,h:104,l:98})[0].pattern,"bullish-engulfing");
 let g=Array.from({length:390},(_,i)=>bar(i,100,100,100,100));for(let i=15;i<20;i++)g[i]=bar(i,103,104,103,104);for(let i=20;i<25;i++)g[i]=bar(i,101,102,101,102);
 let a=signals(g,features(g,100),{atr:10,high:120,low:80},null,385);assert(a.S2.some(x=>x.i===25&&x.dir===1));
 let mirror=rows.map((b,i)=>bar(i,200-b.o,200-b.l,200-b.h,200-b.c,b.v));let ms=signals(mirror,features(mirror,100),{atr:10,high:102,low:98},null,385);assert.equal(ms.S1[0].dir,1);assert.equal(ms.S1[0].stop,96.5);
 let shortGap=g.map((b,i)=>bar(i,200-b.o,200-b.l,200-b.h,200-b.c,b.v));assert(signals(shortGap,features(shortGap,100),{atr:10,high:120,low:80},null,385).S2.some(x=>x.i===25&&x.dir===-1));
 let candle=Array.from({length:390},(_,i)=>bar(i,100,100,100,100));for(let i=5;i<10;i++)candle[i]=bar(i,103,104,99,100);for(let i=10;i<15;i++)candle[i]=bar(i,99,104,98,104);assert(signals(candle,features(candle,100),{atr:10,high:120,low:98},null,385).S3.some(x=>x.i===15&&x.dir===1));
 let q=new Map([[qkey("X",r.entry),{bp:99,ap:101}],[qkey("X",r.exit),{bp:99,ap:101}]]);let cost=withCost(r,"X",q);assert(cost.net<r.gross&&cost.stress<cost.net);assert.equal(withCost(r,"X",new Map()).net,null);
 let flat=simulate(Array.from({length:390},(_,i)=>bar(i,100,100,100,100)),f,{i:30,dir:1,stop:90},"S2",385);assert.equal(flat.exit,bar(90).t);assert.equal(flat.status,"time");let longRows=Array.from({length:390},(_,i)=>bar(i,100,100,100,100));let end=simulate(longRows,f,{i:30,dir:1,stop:90},"S1",385);assert.equal(end.exit,bar(385).t);assert.equal(end.status,"session-flat");longRows[385].synthetic=true;assert.equal(simulate(longRows,f,{i:30,dir:1,stop:90},"S1",385).status,"unresolved");
 let rr=Array.from({length:60},(_,i)=>({date:sessions[i].date,net:1,random:{net:0}}));assert.deepEqual(ci(rr,"excess").corrected,[1,1]);assert.equal(report([]).qualifies,false);
 assert.equal(months.at(-1),"2023-12");assert.equal(N,409);console.log("PASS: S1 sweep/next-open/stop-first, synthetic rejection, S2 midpoint retrace, S3 engulfing, time exit, costs/stress/missing, paired bootstrap and fail-closed gate; development boundary");
}else{
 let root=assertRoot(workerRoot());assert(process.argv.length<=4&&!process.argv.includes("--test"),"Development only");
 if(isMainThread&&process.argv[3]==="--download-development-quotes")await downloadQuotes(root);
 else{
  assert(!isMainThread||process.argv.length===3,"Unknown option");
  let manifest=await json("./sip-four-year-pit-manifest.json"),symbols=manifest.selection.map(x=>x.symbol).filter(s=>!RESEARCH_EXCLUDED.has(s)&&s!=="SPY");assert(manifest.frozen&&symbols.length===189);
  if(isMainThread)assert((await fs.stat(path.join(root,"bars-v2"))).isDirectory(),"Missing SIP bar cache");
  let progress=isMainThread?await dashboardProgress(root,symbols):null;
  try{let parts=await runSymbolPool(import.meta.url,root,symbols,processSymbol,{onProgress:progress?.onProgress});
  if(isMainThread){let quotes=await loadQuotes(root,symbols),events=parts.flatMap(p=>p.output).map(r=>({...r,...withCost(r,r.symbol,quotes),random:withCost(r.random,r.symbol,quotes)})),results={};
   for(let id of ids)for(let side of ["long","short"])results[id+"-"+side]=report(events.filter(r=>r.strategy===id&&r.side===side));
   let trials=Object.entries(results).map(([id,r])=>({id,dailySharpe:r.dailySharpe})),complete=trials.every(x=>finite(x.dailySharpe));
   for(let r of Object.values(results)){r.deflatedSharpe=null;r.deflatedSharpeReason="Historical trial Sharpe variance unavailable; full DSR cannot be estimated honestly";r.provisionalDSR=complete?deflatedSharpe(r.daily,{complete:true,trialCount:N,trials}):null;r.provisionalDSR2x=complete?deflatedSharpe(r.daily,{complete:true,trialCount:N,trials},2):null;delete r.daily}
   let dataComplete=parts.every(p=>p.coverage.months===24);if(!dataComplete)for(let r of Object.values(results)){r.checks.dataComplete=false;r.qualifies=false}
   let summary={scope:[START,END],universe:symbols.length,trialN:N,sensitivityN:N*2,dataComplete,quoteObservations:quotes.size,coverage:parts.map(({symbol,coverage})=>({symbol,...coverage})),costModel:"strictly prior <=5s SIP boundary quotes plus 0.1 prior Wilder 1m ATR per fill; 2x stress; intrabar exit quote is a minute-start proxy",dsrNote:"Provisional six-trial variance only; not full historical DSR",results};
   await atomic(path.join(root,"development-ict-candle-events.json"),events);await atomic(path.join(root,"development-ict-candle-summary.json"),summary);await progress.finish(events,summary);console.log(JSON.stringify({...summary,coverage:undefined},null,2));
  }}catch(e){if(progress)await progress.fail(e);throw e}
 }
}
