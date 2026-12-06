import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import {runSymbolPool,workerRoot,isMainThread} from "./research-symbol-pool.mjs";
import {readResearchSession,adjustBar,canFill,localTime,RESEARCH_EXCLUDED} from "./research-cache-reader.mjs";
function outcome(rows){
 let high=Math.max(...rows.slice(0,5).map(x=>x.adjusted.h)),low=Math.min(...rows.slice(0,5).map(x=>x.adjusted.l));
 let i=rows.findIndex((x,j)=>j>=5&&x.adjusted.c>high);
 if(i<0)return {status:"no-signal"};
 let entry=rows[i+1];if(!entry||!canFill(entry.raw)||Date.parse(entry.raw.t)-Date.parse(rows[i].raw.t)!==60000)return {status:"unfilled"};
 let price=entry.adjusted.o;
 for(let j=i+1;j<rows.length;j++){let x=rows[j];if(!canFill(x.raw))continue;if(x.adjusted.l<=low){let exit=Math.min(x.adjusted.o,low);return {status:"stop",gross:100*(exit/price-1),entry:entry.raw.t,exit:x.raw.t}}}
 let exit=rows.at(-1);return canFill(exit.raw)?{status:"close",gross:100*(exit.adjusted.c/price-1),entry:entry.raw.t,exit:exit.raw.t}:{status:"unresolved"};
}
const median=a=>{a=[...a].sort((x,y)=>x-y);return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2};
async function processSymbol(root,symbol){let byDate=new Map();
 let history=[];for(let y=2022;y<=2023;y++)for(let n=1;n<=12;n++){let m=y+"-"+String(n).padStart(2,"0"),asOf=m+"-"+String(new Date(Date.UTC(y,n,0)).getUTCDate()).padStart(2,"0"),data=await readResearchSession(path.join(root,"bars-v2",symbol,m+".json.gz"),symbol,m,{asOf}),days=new Map();for(let x of data.bars){let day=localTime(x.raw.t).date,a=days.get(day)??[];a.push(adjustBar(symbol,x.raw,day));days.set(day,a)}
 for(let [date,rows] of days){let initial=rows.slice(0,5),first=initial.length===5&&localTime(initial[0].raw.t).clock==="09:30"&&localTime(initial[4].raw.t).clock==="09:34",turnover=rows.reduce((s,x)=>s+(x.raw.vw??x.raw.c)*x.raw.v,0),volume=initial.reduce((s,x)=>s+x.raw.v,0);
 let trailing=history.slice(-20),prior=history.slice(-14);if(first&&trailing.length>=14&&median(trailing.map(x=>x.turnover))>=1e8&&prior.length===14&&prior.every(x=>x.first)){let base=prior.reduce((s,x)=>s+adjustBar(symbol,{t:x.t,v:x.volume},date).adjusted.v,0)/14;if(base>0){let a=byDate.get(date)??[];a.push({symbol,ratio:volume/base,...outcome(rows)});byDate.set(date,a)}}
 history.push({t:rows[0].raw.t,first,turnover,volume});if(history.length>20)history.shift();
 }}
 return [...byDate];
}
if(process.argv.includes("--self-test")){
 let rows=Array.from({length:8},(_,i)=>({raw:{t:new Date(Date.parse("2022-01-03T14:30:00Z")+i*60000).toISOString(),v:10},adjusted:{o:100,h:i<5?101:103,l:99,c:i<5?100:102,v:10}}));rows[6].adjusted={o:102,h:103,l:98,c:102,v:10};assert.equal(outcome(rows).status,"stop");rows[6].raw.synthetic=true;assert.equal(outcome(rows).status,"unfilled");console.log("PASS: ORB next-minute entry, stop crossing, synthetic entry rejection");
}else{
 let root=workerRoot();assert(root,"Supply cache root");assert(!process.argv.includes("--test"),"Development only");
 let manifest=JSON.parse(await fs.readFile(new URL("./sip-four-year-pit-manifest.json",import.meta.url))),symbols=manifest.selection.map(x=>x.symbol).filter(s=>!RESEARCH_EXCLUDED.has(s)&&s!=="SPY");
 let parts=await runSymbolPool(import.meta.url,root,symbols,processSymbol);if(isMainThread){let byDate=new Map();for(let part of parts)for(let [date,rows] of part){let a=byDate.get(date)??[];a.push(...rows);byDate.set(date,a)}
 let selected=[...byDate].sort((a,b)=>a[0].localeCompare(b[0])).flatMap(([date,a])=>a.sort((x,y)=>y.ratio-x.ratio||x.symbol.localeCompare(y.symbol)).slice(0,20).map(x=>({...x,date}))),closed=selected.filter(x=>Number.isFinite(x.gross)),gain=closed.filter(x=>x.gross>0).reduce((s,x)=>s+x.gross,0),loss=-closed.filter(x=>x.gross<0).reduce((s,x)=>s+x.gross,0),report={scope:"2022–2023 gross screen only; frozen ORB rule; no event quotes",selected:selected.length,closed:closed.length,uniqueSymbols:new Set(closed.map(x=>x.symbol)).size,dates:new Set(closed.map(x=>x.date)).size,meanGross:closed.length?(gain-loss)/closed.length:null,grossPF:loss?gain/loss:null,exitMix:selected.reduce((s,x)=>(s[x.status]=(s[x.status]??0)+1,s),{}),net:null,qualifies:false};await fs.writeFile(path.join(root,"development-orb-summary.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
 }
}
