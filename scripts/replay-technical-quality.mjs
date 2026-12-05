/** Compare fixed research models over identical licensed regular-session histories. */
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,readdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const directory=process.argv[2];if(!directory)throw Error("Supply normalized licensed history directory");
const root=fileURLToPath(new URL("../",import.meta.url)),tmp=mkdtempSync(join(tmpdir(),"quality-"));
try{
 execFileSync(process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"--target","es2022","--module","commonjs","--moduleResolution","node","--skipLibCheck","--strict","--rootDir",join(root,"src/lib"),"--outDir",tmp,join(root,"src/lib/market/technical-quality-replay.ts"),join(root,"src/lib/market/momentum-scan-slot.ts")],{cwd:root,stdio:["ignore","inherit","inherit"]});
 const require=createRequire(import.meta.url),{replayQualitySession,qualityQualification}=require(join(tmp,"market/technical-quality-replay.js")),{replayTechnicalSession}=require(join(tmp,"market/technical-replay.js")),{regularSessionBounds}=require(join(tmp,"market/momentum-scan-slot.js"));
 const sessions=readdirSync(directory).filter(f=>/^\d{4}-\d{2}-\d{2}-[A-Z][A-Z0-9.-]*\.json$/.test(f)).sort().map(f=>{const date=f.slice(0,10),symbol=f.slice(11,-5),bars=JSON.parse(readFileSync(join(directory,f),"utf8")),bounds=regularSessionBounds(date);if(!bounds||!Array.isArray(bars)||bars.some((b,i)=>Date.parse(b.timestamp)<bounds.start||Date.parse(b.timestamp)>=bounds.end||(i>0&&Date.parse(b.timestamp)<=Date.parse(bars[i-1].timestamp))))throw Error("Invalid session "+f);return {date,symbol,bars,start:new Date(bounds.start).toISOString(),expected:(bounds.end-bounds.start)/60000};});
 const dates=[...new Set(sessions.map(s=>s.date))].sort();if(dates.length<3)throw Error("At least 3 dates");
 const holdout=dates.slice(Math.ceil(dates.length*.6));
 const summarize=entries=>{const values=entries.filter(e=>e.outcome).map(e=>e.outcome.netReturnPct),wins=values.filter(x=>x>0),losses=values.filter(x=>x<0),loss=-losses.reduce((a,b)=>a+b,0);return {entries:entries.length,observations:values.length,winRatePct:values.length?100*wins.length/values.length:null,expectancyPct:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,profitFactor:loss>0?wins.reduce((a,b)=>a+b,0)/loss:null};};
 const results=[];
 for(const cost of [12,25]){
  const v2=[],v3=[],v4=[];
  for(const s of sessions){
   const options={symbol:s.symbol,sessionStart:s.start,costBpsPerSide:cost};
   v2.push(...replayTechnicalSession(s.bars,{...options,feed:"iex",assumedSpreadBps:20}).map(e=>({date:s.date,symbol:s.symbol,direction:e.signal.direction,outcome:e.outcomes["15"]})));
   v3.push(...replayQualitySession(s.bars,{...options,spreadBps:20,horizon:15}).map(e=>({date:s.date,symbol:s.symbol,direction:e.quality.direction,profile:e.quality.profile,setup:e.quality.setup,outcome:e.outcome})));
   if(process.argv.includes("--rolling"))v4.push(...replayQualitySession(s.bars,{...options,spreadBps:20,horizon:15,rolling:true}).map(e=>({date:s.date,symbol:s.symbol,direction:e.quality.direction,profile:e.quality.profile,setup:e.quality.setup,outcome:e.outcome})));
  }
  for(const [model,rows] of [["episode-v2",v2],["quality-v3",v3],...(process.argv.includes("--rolling")?[["quality-v4",v4]]:[])])for(const set of ["development","holdout"]){const selected=rows.filter(e=>holdout.includes(e.date)===(set==="holdout"));results.push({model,set,costBpsPerSide:cost,...summarize(selected),byDirection:Object.fromEntries(["bullish","bearish"].map(d=>[d,summarize(selected.filter(e=>e.direction===d))])),byProfile:Object.fromEntries(["liquid","thin","unknown"].map(p=>[p,summarize(selected.filter(e=>e.profile===p))])),bySetup:Object.fromEntries(["breakout","reversal"].map(p=>[p,summarize(selected.filter(e=>e.setup===p))]))});}
 }
 const candidate=process.argv.includes("--rolling")?"quality-v4":"quality-v3";
 const normal=results.find(r=>r.model===candidate&&r.set==="holdout"&&r.costBpsPerSide===12),stress=results.find(r=>r.model===candidate&&r.set==="holdout"&&r.costBpsPerSide===25);
 const qualification={sessions:holdout.length,symbols:new Set(sessions.filter(s=>holdout.includes(s.date)).map(s=>s.symbol)).size,observations:normal.observations,expectancyPct:normal.expectancyPct,profitFactor:normal.profitFactor,stressExpectancyPct:stress.expectancyPct};
 console.log(JSON.stringify({version:candidate+"-research",dates,holdout,symbols:[...new Set(sessions.map(s=>s.symbol))],stockSessions:sessions.length,observedMinutes:sessions.reduce((n,s)=>n+s.bars.length,0),expectedMinutes:sessions.reduce((n,s)=>n+s.expected,0),horizonMinutes:15,assumedSpreadBps:20,results,qualification,qualified:qualityQualification(qualification),limitations:["IEX partial venue bars, assumed spread and friction, no historical borrow/halts or execution guarantees.","Per-episode returns, not portfolio P&L; sample may overlap across symbols.","Fixed rules, no tuning on this holdout."]},null,2));
}finally{rmSync(tmp,{recursive:true,force:true});}
