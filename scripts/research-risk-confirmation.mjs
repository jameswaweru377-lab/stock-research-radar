import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import {runSymbolPool,workerRoot,isMainThread} from "./research-confirmation-pool.mjs";
import {readResearchSession,adjustBar,canFill,localTime,RESEARCH_EXCLUDED} from "./research-cache-reader.mjs";
const H=[15,30,60],F=["A-market-decline","B-overextended","C-first-15m","D-wide-spread","E-earnings","F-stock-decline"];
const retained=F.filter((_,i)=>[1,2,5].includes(i));
function flags({bar,spy,vwap,atr,elapsed,prior30,spread,spreadMedian,earnings}){
 return [
  spy&&Number.isFinite(spy.vwap)&&spy.open>0?spy.close/spy.open-1<-.005&&spy.close<spy.vwap:null,
  Number.isFinite(vwap)&&Number.isFinite(atr)?bar.c>vwap+2*atr:null,
  elapsed>=1&&elapsed<=15,
  Number.isFinite(spread)&&Number.isFinite(spreadMedian)?spread>2*spreadMedian:null,
  typeof earnings==="boolean"?earnings:null,
  prior30>0?bar.c/prior30-1<-.03:null
 ];
}
function marks(rows,i,h){let a=rows[i+1],b=rows[i+h];if(!a||!b||!canFill(a.raw)||!canFill(b.raw)||Date.parse(b.raw.t)-Date.parse(a.raw.t)!==(h-1)*60000)return null;let lowest=Infinity;for(let j=i+1;j<=i+h;j++)if(canFill(rows[j].raw))lowest=Math.min(lowest,rows[j].adjusted.l);return {ret:100*(b.adjusted.c/a.adjusted.o-1),mae:100*Math.max(0,(a.adjusted.o-lowest)/a.adjusted.o)}}
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function ci(values){if(values.length<60)return null;let random=rng(1552026),dist=[];for(let d=0;d<10000;d++){let sum=0,k=0;while(k<values.length){let i=Math.floor(random()*(values.length-4));for(let j=0;j<5&&k<values.length;j++,k++)sum+=values[i+j]}dist.push(sum/values.length)}dist.sort((a,b)=>a-b);let q=p=>dist[Math.floor((dist.length-1)*p)];return {ordinary:[q(.025),q(.975)],corrected:[q(.025/36),q(1-.025/36)]}}
function features(rows){let volume=0,dollars=0,atr=null,sum=0;return rows.map((x,i)=>{let b=x.adjusted;volume+=b.v;dollars+=(b.vw??(b.h+b.l+b.c)/3)*b.v;if(i){let prev=rows[i-1].adjusted.c,tr=Math.max(b.h-b.l,Math.abs(b.h-prev),Math.abs(b.l-prev));if(i<=14){sum+=tr;if(i===14)atr=sum/14}else atr=(atr*13+tr)/14}return {vwap:volume?dollars/volume:null,atr}})}
async function loadMonth(root,symbol,m){let asOf=m+"-"+String(new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5)),0)).getUTCDate()).padStart(2,"0"),data=await readResearchSession(path.join(root,"bars-v2",symbol,m+".json.gz"),symbol,m,{asOf});let out=new Map();for(let x of data.bars){let d=localTime(x.raw.t).date;let a=out.get(d)??[];a.push(adjustBar(symbol,x.raw,d));out.set(d,a)}return out}
const marketCache=new Map();
async function marketFor(root,m){if(marketCache.has(m))return marketCache.get(m);let spy=await loadMonth(root,"SPY",m),market=new Map();for(let [day,rows] of spy){let feat=features(rows),first=rows.find(x=>canFill(x.raw));for(let i=0;i<rows.length;i++)market.set(Date.parse(rows[i].raw.t),{open:first&&Date.parse(first.raw.t)<=Date.parse(rows[i].raw.t)?first.adjusted.o:null,close:rows[i].adjusted.c,vwap:feat[i].vwap})}marketCache.set(m,market);return market}
async function processSymbol(root,symbol){
 let acc=Object.fromEntries(F.map(f=>[f,Object.fromEntries(H.map(h=>[h,{days:new Map(),unknown:0,missing:0}]))]));
 for(let y=2024;y<=2025;y++)for(let month=1;month<=12;month++){
  let m=y+"-"+String(month).padStart(2,"0"),market=null;

 let data=await loadMonth(root,symbol,m);for(let [day,rows] of data){let feat=features(rows);for(let i=0;i<rows.length;i++){let b=rows[i],clock=localTime(b.raw.t).clock,elapsed=Number(clock.slice(0,2))*60+Number(clock.slice(3))-569,prev=rows[i-30],v=flags({bar:b.adjusted,spy:null,vwap:feat[i].vwap,atr:feat[i].atr,elapsed,prior30:prev&&Date.parse(b.raw.t)-Date.parse(prev.raw.t)===30*60000?prev.adjusted.c:null});for(let h of H){let out=marks(rows,i,h);for(let j of [1,2,5]){let a=acc[F[j]][h];if(v[j]===null){a.unknown++;continue}if(!out){a.missing++;continue}let d=a.days.get(day)??{on:{n:0,ret:0,mae:0},off:{n:0,ret:0,mae:0}},side=v[j]?d.on:d.off;side.n++;side.ret+=out.ret;side.mae+=out.mae;a.days.set(day,d)}}}}
 }
 return Object.fromEntries(F.map(f=>[f,Object.fromEntries(H.map(h=>[h,{...acc[f][h],days:[...acc[f][h].days]}]))]));
}
if(process.argv.includes("--self-test")){
 assert.deepEqual(flags({bar:{c:96},spy:{close:99,open:100,vwap:99.5},vwap:90,atr:2,elapsed:10,prior30:100}),[true,true,true,null,null,true]);assert.deepEqual(flags({bar:{c:100},spy:{close:100,open:100,vwap:100},vwap:100,atr:1,elapsed:16,prior30:100,spread:20,spreadMedian:10,earnings:false}),[false,false,false,false,false,false]);let c=ci(Array(60).fill(-1));assert.deepEqual(c.corrected,[-1,-1]);assert.equal(ci(Array(59).fill(1)),null);console.log("PASS: six tri-state risk conditions and 36-test corrected block bootstrap fixture");
}else{
 let root=workerRoot();assert(root,"Supply cache root");assert(!process.argv.includes("--test"),"Confirmation only");
 let manifest=JSON.parse(await fs.readFile(new URL("./sip-four-year-pit-manifest.json",import.meta.url))),symbols=manifest.selection.map(x=>x.symbol).filter(s=>!RESEARCH_EXCLUDED.has(s)&&s!=="SPY");
 let output=path.join(root,"test-risk-flags-confirmation.json"),dev;if(isMainThread){try{console.log(await fs.readFile(output,"utf8"));process.exit(0)}catch(e){if(e.code!=="ENOENT")throw e}dev=JSON.parse(await fs.readFile(path.join(root,"development-risk-flags-summary.json"),"utf8"));for(let f of retained)assert(H.some(h=>dev.results[f][h].retain),`Missing development retention: ${f}`)}
 let parts=await runSymbolPool(import.meta.url,root,symbols,processSymbol,{});if(isMainThread){
 let acc=Object.fromEntries(F.map(f=>[f,Object.fromEntries(H.map(h=>[h,{days:new Map(),unknown:0,missing:0}]))]));
 for(let part of parts)for(let f of retained)for(let h of H){let src=part[f][h],dst=acc[f][h];dst.unknown+=src.unknown;dst.missing+=src.missing;for(let [date,row] of src.days){let d=dst.days.get(date)??{on:{n:0,ret:0,mae:0},off:{n:0,ret:0,mae:0}};for(let side of ["on","off"])for(let k of ["n","ret","mae"])d[side][k]+=row[side][k];dst.days.set(date,d)}}
 let results={};for(let f of retained){results[f]={};for(let h of H){let a=acc[f][h],days=[...a.days].sort((x,y)=>x[0].localeCompare(y[0])).map(x=>x[1]),paired=days.filter(x=>x.on.n&&x.off.n),metric=k=>{let on=days.reduce((s,x)=>s+x.on[k],0),off=days.reduce((s,x)=>s+x.off[k],0),nOn=days.reduce((s,x)=>s+x.on.n,0),nOff=days.reduce((s,x)=>s+x.off.n,0),diff=paired.map(x=>x.on[k]/x.on.n-x.off[k]/x.off.n);return {nOn,nOff,on:nOn?on/nOn:null,off:nOff?off/nOff:null,pairedDifference:diff.length?diff.reduce((s,x)=>s+x,0)/diff.length:null,pairedDays:diff.length,ci:ci(diff)}};let ret=metric("ret"),mae=metric("mae");results[f][h]={ret,mae,unknown:a.unknown,missing:a.missing,confirmation:{ret:dev.results[f][h].ret.ci?.corrected[1]<0?!!(ret.ci?.corrected[1]<0):null,mae:dev.results[f][h].mae.ci?.corrected[0]>0?!!(mae.ci?.corrected[0]>0):null}}}
 }let report={scope:"2024–2025 one-time confirmation; original 36-test correction retained; only development-significant endpoints qualify",results,confirmed:Object.fromEntries(retained.map(f=>[f,H.some(h=>Object.values(results[f][h].confirmation).includes(true))]))};await fs.writeFile(output+".tmp",JSON.stringify(report,null,2));await fs.rename(output+".tmp",output);console.log(JSON.stringify(report))
 }
}
