import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import {runSymbolPool,workerRoot,isMainThread} from "./research-symbol-pool.mjs";
import {readResearchSession,canFill,localTime,RESEARCH_EXCLUDED} from "./research-cache-reader.mjs";
const json=async n=>JSON.parse(await fs.readFile(new URL(n,import.meta.url)));
const calendar=(await json("./research-trading-calendar.json")).sessions.filter(x=>x.date>="2022-01-01"&&x.date<="2023-12-31"),indices=new Map(calendar.map((x,i)=>[x.date,i])),actions=await json("./research-split-actions.json");
function priorStats(history,symbol,date){
 if(history.length<15)return null;
 let events=actions.events.filter(x=>x.symbol===symbol&&x.exDate<=date);
 let adjusted=history.map(x=>{let f=events.filter(e=>e.exDate>x.date).reduce((n,e)=>n*e.newRate/e.oldRate,1);return {...x,h:x.h/f,l:x.l/f,c:x.c/f,v:x.v*f,opening:x.opening*f}});
 let atr=0;for(let i=1;i<adjusted.length;i++){let x=adjusted[i],p=adjusted[i-1],tr=Math.max(x.h-x.l,Math.abs(x.h-p.c),Math.abs(x.l-p.c));atr=i<=14?atr+tr/14:(atr*13+tr)/14}
 let tail=adjusted.slice(-14);return {atr,volume:tail.reduce((n,x)=>n+x.v,0)/14,opening:tail.reduce((n,x)=>n+x.opening,0)/14};
}
function outcome(rows,atr){
 let init=rows.slice(0,5),first=init[0],last=init[4],dir=Math.sign(last.c-first.o),high=Math.max(...init.map(x=>x.h)),low=Math.min(...init.map(x=>x.l));
 if(!dir)return {status:"flat"};
 let trigger=dir>0?high:low;
 let i=rows.findIndex((b,j)=>j>=5&&canFill(b)&&(dir>0?b.h>=trigger:b.l<=trigger));
 if(i<0)return {status:"no-fill",dir};
 let b=rows[i],price=dir>0?Math.max(b.o,trigger):Math.min(b.o,trigger),stop=price-dir*.1*atr;
 let finish=(status,x,exitPrice)=>({status,dir,entry:b.t,exit:x.t,entryPrice:price,exitPrice,gross:100*dir*(exitPrice-price)/price,r:dir*(exitPrice-price)/(.1*atr)});
 for(let j=i;j<rows.length;j++){let x=rows[j];if(!canFill(x))continue;if(dir>0?x.l<=stop:x.h>=stop)return finish("stop",x,j===i?stop:dir>0?Math.min(x.o,stop):Math.max(x.o,stop))}
 let end=rows.at(-1);return canFill(end)?finish("close",end,end.c):{status:"unresolved",dir,entry:b.t,entryPrice:price};
}
async function processSymbol(root,symbol){let output=[],history=[],prev=-2;
 for(let y=2022;y<=2023;y++)for(let n=1;n<=12;n++){let m=y+"-"+String(n).padStart(2,"0"),asOf=m+"-"+String(new Date(Date.UTC(y,n,0)).getUTCDate()).padStart(2,"0"),data=await readResearchSession(path.join(root,"bars-v2",symbol,m+".json.gz"),symbol,m,{asOf}),days=new Map();
 for(let x of data.bars){let day=localTime(x.raw.t).date,a=days.get(day)??[];a.push(x.raw);days.set(day,a)}
 for(let [date,rows] of days){let idx=indices.get(date),session=calendar[idx];if(idx!==prev+1)history=[];prev=idx;let first=rows[0],last=rows.at(-1),clock=localTime(last.t).clock,expected=Number(session.close.slice(0,2))*60+Number(session.close.slice(3,5))-1,complete=canFill(first)&&canFill(last)&&localTime(first.t).clock==="09:30"&&Number(clock.slice(0,2))*60+Number(clock.slice(3,5))===expected;
 let five=rows.slice(0,5),valid=five.length===5&&canFill(five[0])&&canFill(five[4])&&Date.parse(five[4].t)-Date.parse(five[0].t)===240000,opening=five.reduce((s,b)=>s+b.v,0),stats=priorStats(history,symbol,date);
 if(valid&&localTime(first.t).clock==="09:30"&&first.o>5&&stats&&stats.volume>=1e6&&stats.atr>.5&&stats.opening>0&&opening>=stats.opening)output.push([date,{symbol,ratio:opening/stats.opening,...outcome(rows,stats.atr)}]);
 if(complete&&valid)history.push({date,h:Math.max(...rows.map(b=>b.h)),l:Math.min(...rows.map(b=>b.l)),c:last.c,v:rows.reduce((s,b)=>s+b.v,0),opening});else history=[];
 }}return output;
}
function metrics(rows){let closed=rows.filter(x=>Number.isFinite(x.gross)),gain=closed.reduce((n,x)=>n+Math.max(0,x.gross),0),loss=closed.reduce((n,x)=>n+Math.max(0,-x.gross),0);return {selected:rows.length,closed:closed.length,meanGross:closed.length?(gain-loss)/closed.length:null,grossPF:loss?gain/loss:null,winRate:closed.length?closed.filter(x=>x.gross>0).length/closed.length:null,exitMix:rows.reduce((s,x)=>(s[x.status]=(s[x.status]??0)+1,s),{})}}
if(process.argv.includes("--self-test")){
 let rows=Array.from({length:7},(_,i)=>({t:new Date(Date.parse("2022-01-03T14:30:00Z")+i*60000).toISOString(),o:100,h:101,l:99,c:101,v:10}));rows[5]={...rows[5],o:102,h:103,l:100};assert.equal(outcome(rows,10).status,"stop");rows[4].c=99;rows[5]={...rows[5],o:98,h:100,l:97};assert.equal(outcome(rows,10).dir,-1);rows[5].synthetic=true;rows[6].synthetic=true;assert.equal(outcome(rows,10).status,"no-fill");console.log("PASS: long and short stop-entry fixture, adverse same-minute stop, synthetic fill rejection");
}else{
 let root=workerRoot();assert(root&&!process.argv.includes("--test"),"Development only");let manifest=await json("./sip-four-year-pit-manifest.json"),symbols=manifest.selection.map(x=>x.symbol).filter(s=>!RESEARCH_EXCLUDED.has(s)&&s!=="SPY");assert.equal(symbols.length,189);
 let parts=await runSymbolPool(import.meta.url,root,symbols,processSymbol);if(isMainThread){let days=new Map();for(let part of parts)for(let [date,x] of part){let a=days.get(date)??[];a.push(x);days.set(date,a)}let selected=[...days].sort((a,b)=>a[0].localeCompare(b[0])).flatMap(([date,a])=>a.sort((x,y)=>y.ratio-x.ratio||x.symbol.localeCompare(y.symbol)).slice(0,20).map(x=>({...x,date}))),all=metrics(selected),report={scope:"2022–2023 gross development only",trialN:403,sensitivityN:806,...all,long:metrics(selected.filter(x=>x.dir===1)),short:metrics(selected.filter(x=>x.dir===-1)),grossScreen:all.grossPF!==null&&all.grossPF>=1.3,net:null,stress:null,randomCI:null,deflatedSharpe:null,qualifies:false,testScheduled:false};await fs.writeFile(path.join(root,"development-orb-a2-events.json"),JSON.stringify(selected));await fs.writeFile(path.join(root,"development-orb-a2-summary.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report))}
}
