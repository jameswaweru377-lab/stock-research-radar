/** Native 5-minute IEX research, fixed model comparison, no provider calls. */
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,readdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const dir=process.argv[2];if(!dir)throw Error("Supply licensed native 5-minute history directory");
const root=fileURLToPath(new URL("../",import.meta.url)),tmp=mkdtempSync(join(tmpdir(),"five-minute-"));
try{
 execFileSync(process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"--target","es2022","--module","commonjs","--moduleResolution","node","--skipLibCheck","--strict","--rootDir",join(root,"src/lib"),"--outDir",tmp,join(root,"src/lib/market/technical-five-minute.ts"),join(root,"src/lib/market/technical-quality-replay.ts"),join(root,"src/lib/market/momentum-scan-slot.ts")],{cwd:root,stdio:["ignore","inherit","inherit"]});
 const require=createRequire(import.meta.url),{replayFiveMinute,validFiveMinuteBar}=require(join(tmp,"market/technical-five-minute.js")),{qualityQualification}=require(join(tmp,"market/technical-quality-replay.js")),{regularSessionBounds}=require(join(tmp,"market/momentum-scan-slot.js"));
 const sessions=readdirSync(dir).filter(f=>/^\d{4}-\d{2}-\d{2}-[A-Z][A-Z0-9.-]*\.json$/.test(f)).sort().map(f=>{const date=f.slice(0,10),symbol=f.slice(11,-5),bars=JSON.parse(readFileSync(join(dir,f),"utf8")),bounds=regularSessionBounds(date);if(!bounds||!Array.isArray(bars)||bars.some((b,i)=>!validFiveMinuteBar(b)||Date.parse(b.timestamp)<bounds.start||Date.parse(b.timestamp)>=bounds.end||(i>0&&Date.parse(b.timestamp)<=Date.parse(bars[i-1].timestamp))))throw Error("Invalid session "+f);return {date,symbol,bars,expected:(bounds.end-bounds.start)/300000};});
 const dates=[...new Set(sessions.map(s=>s.date))].sort();if(dates.length<4)throw Error("At least four dates");
 const holdout=dates.slice(Math.floor(dates.length/2));
 const summarize=entries=>{const values=entries.filter(e=>e.outcome).map(e=>e.outcome.netReturnPct),wins=values.filter(x=>x>0),losses=values.filter(x=>x<0),loss=-losses.reduce((a,b)=>a+b,0);return {entries:entries.length,observations:values.length,winRatePct:values.length?100*wins.length/values.length:null,expectancyPct:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,profitFactor:loss>0?wins.reduce((a,b)=>a+b,0)/loss:null};};
 const extended=process.argv.includes("--extended")||process.argv.includes("--relative");
 const relative=process.argv.includes("--relative");
 const market=new Map(sessions.filter(s=>s.symbol==="SPY").map(s=>[s.date,s.bars]));
 const universe=relative?sessions.filter(s=>s.symbol!=="SPY"):sessions;
 const models=["momentum-baseline","structure-breakout","trend-pullback",...(extended?["range-reversal","opening-range-breakout"]:[]),...(relative?["relative-strength-breakout"]:[])],results=[];
 const horizon=extended?12:3;
 for(const model of models)for(const cost of [12,25]){
  const rows=universe.flatMap(s=>replayFiveMinute(s.bars,model,horizon,cost,20,market.get(s.date)??[]).map(e=>({...e,date:s.date,symbol:s.symbol})));
  for(const set of ["development","holdout"]){
   const selected=rows.filter(e=>holdout.includes(e.date)===(set==="holdout"));
   results.push({model,set,costBpsPerSide:cost,...summarize(selected),fast:summarize(selected.filter(e=>e.setup.fast)),other:summarize(selected.filter(e=>!e.setup.fast)),byDirection:Object.fromEntries(["bullish","bearish"].map(d=>[d,summarize(selected.filter(e=>e.setup.direction===d))])),byProfile:Object.fromEntries(["liquid","thin"].map(p=>[p,summarize(selected.filter(e=>e.setup.profile===p))])),byDate:Object.fromEntries([...new Set(selected.map(e=>e.date))].map(d=>[d,summarize(selected.filter(e=>e.date===d))]))});
  }
 }
 const qualifications=models.map(model=>{const normal=results.find(r=>r.model===model&&r.costBpsPerSide===12&&r.set==="holdout"),stress=results.find(r=>r.model===model&&r.costBpsPerSide===25&&r.set==="holdout");const metrics={sessions:holdout.length,symbols:new Set(universe.filter(s=>holdout.includes(s.date)).map(s=>s.symbol)).size,observations:normal.observations,expectancyPct:normal.expectancyPct,profitFactor:normal.profitFactor,stressExpectancyPct:stress.expectancyPct};return {model,...metrics,qualified:qualityQualification(metrics)};});
 console.log(JSON.stringify({version:"five-minute-research-v1",feed:"Alpaca native IEX 5-minute bars, split adjusted",dates,holdout,symbols:[...new Set(universe.map(s=>s.symbol))],stockSessions:universe.length,observedBars:universe.reduce((n,s)=>n+s.bars.length,0),expectedBars:universe.reduce((n,s)=>n+s.expected,0),benchmark:relative?"SPY":null,horizonMinutes:horizon*5,assumedSpreadBps:20,results,qualifications,limitations:["Only observed IEX venue bars, not NBBO or consolidated data; historical spreads, borrow, halts, and fees not observed. Modeled adverse costs include spread/friction; no guaranteed execution.","Nonoverlapping planned horizons per symbol, but cross-symbol correlation remains. Per-episode returns are not portfolio performance.","Fixed thresholds and models chosen before this cohort; no holdout optimization."]},null,2));
}finally{rmSync(tmp,{recursive:true,force:true});}
