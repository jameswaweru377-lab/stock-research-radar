/** Offline closed-candle research calibration. Usage: node scripts/replay-strategy-calibration.mjs <directory>. */
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const dir=process.argv[2];if(!dir)throw Error("Supply normalized licensed history directory");
const temp=mkdtempSync(join(tmpdir(),"radar-calibration-")),root=fileURLToPath(new URL("../",import.meta.url));
const dates=["2026-10-26","2026-10-27","2026-10-28","2026-10-29","2026-10-30","2026-11-02","2026-11-03","2026-11-04","2026-11-05","2026-11-06","2026-11-09","2026-11-10","2026-11-11","2026-11-12","2026-11-13","2026-11-16","2026-11-17","2026-11-18","2026-11-19","2026-11-20"];
const symbols=["AAPL","AMD","AMZN","ARQQ","BTQ","IONQ","LAES","MSFT","NVDA","QXL","RETO","TSLA"];
const strategies=["volume-breakout","ema-pullback","fair-value-gap","liquidity-sweep","macd-cross"];
try{
 execFileSync(process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"--target","es2022","--module","commonjs","--moduleResolution","node","--skipLibCheck","--strict","--outDir",temp,join(root,"src/lib/market/strategy-calibration.ts"),join(root,"src/lib/market/pattern-replay.ts"),join(root,"src/lib/market/momentum-paper-engine.ts"),join(root,"src/lib/market/momentum-scan-slot.ts")],{cwd:root,stdio:["ignore","inherit","inherit"]});
 const require=createRequire(import.meta.url);
 const {assessGateEvidence,calibrateRule,measureCalibration,COST,CALIBRATION_VERSION,GATES}=require(join(temp,"market/strategy-calibration.js"));
 const {forwardMark,EVALUATION_HORIZONS}=require(join(temp,"market/pattern-replay.js"));
 const {PATTERN_NAMES,analyzePatternTimeframes}=require(join(temp,"market/classical-patterns.js"));
 const {analyzeClosedBars}=require(join(temp,"market/momentum-paper-engine.js"));
 const {regularSessionBounds}=require(join(temp,"market/momentum-scan-slot.js"));
 const rules=[...strategies,...Object.keys(PATTERN_NAMES).filter(id=>id!=="doji").flatMap(id=>[1,5].map(frame=>id+":"+frame))];
 const events=[];let expected=0,iex=0,sip=0,doji=0;
 const warmup=new Map();
 for(const date of dates){
  const bounds=regularSessionBounds(date);if(!bounds)throw Error("Unknown session "+date);
  const {start,end}=bounds;
  for(const symbol of symbols){
   const load=feed=>{const bars=JSON.parse(readFileSync(join(dir,date+"-"+feed+"-"+symbol+".json"),"utf8"));if(!Array.isArray(bars)||bars.some((b,i)=>Date.parse(b.timestamp)<start||Date.parse(b.timestamp)+60000>end||Date.parse(b.timestamp)%60000!==0||i&&Date.parse(b.timestamp)<=Date.parse(bars[i-1].timestamp)))throw Error("Invalid history "+date+" "+symbol);return bars;};
   const a=load("iex"),r=load("sip");expected+=(end-start)/60000;iex+=a.length;sip+=r.length;
   const seen=new Set(),prior=warmup.get(symbol)??[];
   // Evaluate in chronological order; every detector sees only completed IEX candles.
   for(const bar of a){
    const now=Date.parse(bar.timestamp)+60000,stamp=new Date(now).toISOString();
    const f=analyzeClosedBars(a,prior,new Date(start).toISOString(),now),context=analyzePatternTimeframes(a,start,now);
    const fresh=f&&f.closedAt===stamp?f:null;
    const emit=(rule,direction,excludedId=null)=>{
     const key=rule+":"+direction;if(seen.has(key))return;seen.add(key);
     if(direction==="neutral"){doji++;return;}
     const marks=EVALUATION_HORIZONS.map(m=>forwardMark(r,now,m));
     const gates=fresh?assessGateEvidence(fresh,direction,context.patterns.filter(p=>p.id!==excludedId)):[];
     events.push({rule,direction,date,symbol,closedAt:stamp,marks,gates});
    };
    if(fresh)for(const d of ["bullish","bearish"])for(const id of fresh[d])emit(id,d);
    for(const p of context.patterns)if(p.closedAt===stamp)emit(p.id+":"+p.minutes,p.direction,p.id);
   }
   warmup.set(symbol,a);
  }
 }
 const train=events.filter(e=>e.date<=dates[9]),validation=events.filter(e=>e.date>=dates[10]&&e.date<=dates[14]),holdout=events.filter(e=>e.date>=dates[15]);
 const scoped=rule=>[train,validation,holdout].map(s=>s.filter(e=>e.rule===rule));
 const results=rules.map(rule=>({rule,...calibrateRule(...scoped(rule))}));
 const result={version:CALIBRATION_VERSION,dates,symbols,expected,iex,sip,doji,events:events.length,friction:COST,gates:GATES,trainingDates:dates.slice(0,10),validationDates:dates.slice(10,15),holdoutDates:dates.slice(15),
  results,overall: [5,15,60].map(minutes=>({minutes,...measureCalibration(holdout,minutes)}))};
 console.log(JSON.stringify(result,null,2));
}finally{rmSync(temp,{recursive:true,force:true});}
