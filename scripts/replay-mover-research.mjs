import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,readdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const dir=process.argv[2];if(!dir)throw Error("Supply normalized licensed native 5-minute data");
const root=fileURLToPath(new URL("../",import.meta.url)),tmp=mkdtempSync(join(tmpdir(),"mover-"));
try{
 execFileSync(process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"--target","es2022","--module","commonjs","--moduleResolution","node","--skipLibCheck","--strict","--rootDir",join(root,"src/lib"),"--outDir",tmp,join(root,"src/lib/market/technical-portfolio-research.ts"),join(root,"src/lib/market/momentum-scan-slot.ts"),join(root,"src/lib/market/technical-quality-replay.ts")],{cwd:root,stdio:["ignore","inherit","inherit"]});
 const require=createRequire(import.meta.url),{moverSignals,observeMoverOutcome,modeledCostBps}=require(join(tmp,"market/technical-mover-research.js")),{replayResearchPortfolio}=require(join(tmp,"market/technical-portfolio-research.js")),{validFiveMinuteBar}=require(join(tmp,"market/technical-five-minute.js")),{regularSessionBounds}=require(join(tmp,"market/momentum-scan-slot.js")),{qualityQualification}=require(join(tmp,"market/technical-quality-replay.js"));
 let zeroVolumeExcluded=0;
 const sessions=readdirSync(dir).filter(f=>/^\d{4}-\d{2}-\d{2}-[A-Z][A-Z0-9.-]*\.json$/.test(f)).sort().map(f=>{const date=f.slice(0,10),symbol=f.slice(11,-5),raw=JSON.parse(readFileSync(join(dir,f),"utf8")),bounds=regularSessionBounds(date);if(!Array.isArray(raw))throw Error("Invalid session "+f);const bars=raw.filter(b=>b.volume!==0);zeroVolumeExcluded+=raw.length-bars.length;if(!bounds||bars.some((b,i)=>!validFiveMinuteBar(b)||Date.parse(b.timestamp)<bounds.start||Date.parse(b.timestamp)>=bounds.end||(i>0&&Date.parse(b.timestamp)<=Date.parse(bars[i-1].timestamp))))throw Error("Invalid session "+f);return {date,symbol,bars,expected:(bounds.end-bounds.start)/300000};});
 const dates=[...new Set(sessions.map(s=>s.date))].sort(),holdout=dates.slice(Math.floor(dates.length/2));if(dates.length<4)throw Error("At least four dates");
 const costs=[{name:"base",spreadBps:20,slippageBps:2,feeBps:0},{name:"stress",spreadBps:30,slippageBps:8,feeBps:2},{name:"severe",spreadBps:60,slippageBps:15,feeBps:5}];
 const summary=rows=>{const v=rows.filter(r=>r.outcome.status==="closed").map(r=>r.outcome.returnPct),w=v.filter(x=>x>0),l=-v.filter(x=>x<0).reduce((a,b)=>a+b,0);return {signals:rows.length,notFilled:rows.filter(r=>r.outcome.status==="not-filled").length,unresolved:rows.filter(r=>r.outcome.status==="unresolved").length,observations:v.length,winRatePct:v.length?100*w.length/v.length:null,expectancyPct:v.length?v.reduce((a,b)=>a+b,0)/v.length:null,profitFactor:l?w.reduce((a,b)=>a+b,0)/l:null};};
 const results=[];
 for(const model of ["mover-reversal","mover-breakout"])for(const c of costs){
  const signals=[],all=[];
  for(const date of dates){
   const b=regularSessionBounds(date),series=sessions.filter(s=>s.date===date).map(s=>({symbol:date+":"+s.symbol,bars:s.bars}));all.push(...series);
   signals.push(...moverSignals(series,b.start,b.end,model,6,20));
  }
  const map=new Map(all.map(s=>[s.symbol,s.bars])),cost=modeledCostBps(c);
  for(const set of ["development","holdout"]){
   const selected=signals.filter(s=>holdout.includes(s.symbol.slice(0,10))===(set==="holdout"));
   const rows=selected.map(s=>({...s,outcome:observeMoverOutcome(s,map.get(s.symbol),6,cost)}));
   const portfolio=replayResearchPortfolio(selected,all,6,cost);
   results.push({model,set,costScenario:c.name,costBpsPerSide:cost,...summary(rows),byDirection:Object.fromEntries(["bullish","bearish"].map(d=>[d,summary(rows.filter(s=>s.setup.direction===d))])),portfolio:{...portfolio,timeline:undefined}});
  }
 }
 const qualification=["mover-reversal","mover-breakout"].map(model=>{const x=results.find(r=>r.model===model&&r.set==="holdout"&&r.costScenario==="base"),stress=results.find(r=>r.model===model&&r.set==="holdout"&&r.costScenario==="stress"),metrics={sessions:holdout.length,symbols:new Set(sessions.filter(s=>holdout.includes(s.date)).map(s=>s.symbol)).size,observations:x.observations,expectancyPct:x.expectancyPct,profitFactor:x.profitFactor,stressExpectancyPct:stress.expectancyPct};return {model,...metrics,qualified:qualityQualification(metrics)&&x.unresolved===0&&stress.unresolved===0&&x.portfolio.netReturnPct!==null&&x.portfolio.netReturnPct>0&&stress.portfolio.netReturnPct!==null&&stress.portfolio.netReturnPct>0};});
 console.log(JSON.stringify({version:"point-in-time-mover-v1",feed:"Alpaca IEX native 5-minute, split-adjusted",dates,holdout,symbols:[...new Set(sessions.map(s=>s.symbol))],stockSessions:sessions.length,observedBars:sessions.reduce((n,s)=>n+s.bars.length,0),expectedBars:sessions.reduce((n,s)=>n+s.expected,0),zeroVolumeExcluded,costs,horizonMinutes:30,results,qualification,limitations:["Fixed candidate universe, not full historical market or delisted universe. Rankings use only closed data at each detection time.","Hypothetical fills from IEX observed OHLC, no NBBO/borrow/market impact guarantee. Costs are assumptions; short research excluded from cash-only portfolio.","Unresolved filled outcomes invalidate portfolio metrics; entry-level statistics are conditional on observed exits. Five-minute mark drawdown excludes intrabar risk."]},null,2));
}finally{rmSync(tmp,{recursive:true,force:true});}
