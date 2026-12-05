import fs from "node:fs/promises";
import path from "node:path";
import {gunzipSync} from "node:zlib";
import assert from "node:assert/strict";
const readJson=async name=>JSON.parse(await fs.readFile(new URL(name,import.meta.url),"utf8"));
const actions=await readJson("./research-split-actions.json"), calendar=await readJson("./research-trading-calendar.json");
const ny=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
export function localTime(t){let p=Object.fromEntries(ny.formatToParts(new Date(t)).map(x=>[x.type,x.value]));return {date:p.year+"-"+p.month+"-"+p.day,clock:p.hour+":"+p.minute,second:p.second}}
const sessions=new Map(calendar.sessions.map(s=>[s.date,s]));
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
export function regularSession(bar){let {date,clock,second}=localTime(bar.t),s=sessions.get(date);return Boolean(s&&second==="00"&&clock>=s.open&&clock<s.close)}
export function adjustBar(symbol,bar,asOf){
 assert(/^\d{4}-\d{2}-\d{2}$/.test(asOf),"Explicit point-in-time adjustment date required");
 assert(actions.complete&&actions.query.symbols.includes(symbol),"Split coverage not established");
 let date=localTime(bar.t).date;assert(date<=asOf&&asOf<="2025-12-31","Out-of-range or future bar");
 let factor=actions.events.filter(x=>x.symbol===symbol&&x.exDate>date&&x.exDate<=asOf).reduce((f,x)=>f*x.newRate/x.oldRate,1);
 let adjusted={...bar};for(let k of ["o","h","l","c","vw"])if(Number.isFinite(bar[k]))adjusted[k]=bar[k]/factor;
 if(Number.isFinite(bar.v))adjusted.v=bar.v*factor;
 return {raw:{...bar},adjusted,factor,provenance:{feed:"sip",adjustment:"split",rawAdjustment:"raw",asOf}};
}
export async function readRawMonth(file,symbol,month){
 let x=JSON.parse(gunzipSync(await fs.readFile(file)));
 assert(x.version===2&&x.feed==="sip"&&x.symbol===symbol&&x.month===month&&x.complete===true&&Array.isArray(x.bars),"Invalid cache metadata");
 assert(x.adjustment===undefined||x.adjustment==="raw","Non-raw cache");
 return {...x,provenance:{feed:"sip",adjustment:"raw",adjustmentSource:x.adjustment?"file metadata":"v2 downloader requested adjustment=raw"}};
}
export async function readResearchSession(file,symbol,month,{asOf,premarket=false}={}){
 let x=await readRawMonth(file,symbol,month);
 let bars=x.bars.filter(b=>{if(regularSession(b))return true;if(!premarket)return false;let t=localTime(b.t),s=sessions.get(t.date);return Boolean(s&&t.clock>="04:00"&&t.clock<s.open&&t.second==="00")});
 return {provenance:x.provenance,bars:bars.map(b=>adjustBar(symbol,b,asOf))};
}
export async function coverage(root){
 let manifest=await readJson("./sip-four-year-pit-manifest.json"),rows=[],totalBytes=0;
 let months=Array.from({length:48},(_,i)=>new Date(Date.UTC(2022,i,1)).toISOString().slice(0,7));
 for(let {symbol} of manifest.selection){
  let present=0,bytes=0,invalid=[],missing=[],counts=new Map(),duplicates=0;
  for(let month of months){let file=path.join(root,"bars-v2",symbol,month+".json.gz");
   try{let stat=await fs.stat(file);bytes+=stat.size;let x=await readRawMonth(file,symbol,month);present++;
    for(let b of x.bars){if(!regularSession(b))continue;let {date,clock}=localTime(b.t);if(!date.startsWith(month))continue;let c=counts.get(date)??new Set();if(c.has(clock))duplicates++;c.add(clock);counts.set(date,c)}
   }catch(e){if(e.code==="ENOENT")missing.push(month);else invalid.push({month,error:String(e.message)})}
  }
  let days=calendar.sessions.map(s=>{let bars=counts.get(s.date)?.size??0,expected=minutes(s.close)-minutes(s.open);return {date:s.date,bars,expected,complete:bars===expected}});
  let completeDays=days.filter(d=>d.complete).length,observedDays=days.filter(d=>d.bars>0).length;
  let row={symbol,monthsPresent:present,monthsExpected:48,missing,invalid,observedDays,expectedDays:days.length,completeDays,missingDays:days.length-observedDays,regularBars:days.reduce((s,d)=>s+d.bars,0),duplicates,bytes,complete:present===48&&completeDays===days.length&&duplicates===0,days};
  totalBytes+=bytes;rows.push(row);console.log(JSON.stringify({...row,days:undefined}));
 }
 let summary={source:"raw SIP v2 cache; regular session only",symbols:rows.length,totalBytes,completeSymbols:rows.filter(r=>r.complete).length,rows};
 await fs.writeFile(path.join(root,"coverage-report.json"),JSON.stringify(summary,null,2));console.log(JSON.stringify({symbols:summary.symbols,totalBytes,completeSymbols:summary.completeSymbols,report:path.join(root,"coverage-report.json")}));return summary;
}
if(process.argv.includes("--self-test")){
 let old={t:"2024-06-07T14:00:00Z",o:1197.7,h:1216.9171,l:1180.22,c:1208.88,v:41238580,vw:1200.53606};
 let a=adjustBar("NVDA",old,"2024-06-10");assert.equal(a.factor,10);assert.equal(a.adjusted.c,120.888);assert.equal(a.adjusted.v,412385800);assert.equal(a.raw.c,1208.88);assert.equal(adjustBar("NVDA",old,"2024-06-07").factor,1);assert.equal(adjustBar("NVDA",{...old,t:"2024-06-10T14:00:00Z",c:121.79},"2024-06-10").factor,1);
 let rev=actions.events.find(x=>x.newRate<x.oldRate&&x.exDate>"2016-01-02");assert(rev);let prev=new Date(Date.parse(rev.exDate)-86400000).toISOString().slice(0,10);let b=adjustBar(rev.symbol,{t:prev+"T15:00:00Z",c:10,v:1000},rev.exDate);assert(b.adjusted.c>10&&b.adjusted.v<1000);
 assert.equal(regularSession({t:"2024-06-10T13:29:00Z"}),false);assert.equal(regularSession({t:"2024-06-10T13:30:00Z"}),true);assert.equal(regularSession({t:"2024-06-10T19:59:00Z"}),true);assert.equal(regularSession({t:"2024-06-10T20:00:00Z"}),false);
 assert.equal(regularSession({t:"2024-11-29T17:59:00Z"}),true);assert.equal(regularSession({t:"2024-11-29T18:00:00Z"}),false);assert.equal(regularSession({t:"2024-12-25T15:00:00Z"}),false);console.log("PASS: NVDA 10:1 split, causal cutoff, raw preservation, volume adjustment, reverse split, regular open/close, early close, holiday");
}else if(process.argv[2]==="--coverage"){assert(process.argv[3],"Supply cache root");await coverage(path.resolve(process.argv[3]))}
