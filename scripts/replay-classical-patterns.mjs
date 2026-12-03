/** Offline evaluation from local, normalized, licensed minute bars. No raw bars are published.
 * Usage: node scripts/replay-classical-patterns.mjs <directory>
 * Filenames: YYYY-MM-DD-iex-SYMBOL.json and YYYY-MM-DD-sip-SYMBOL.json.
 */
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,readdirSync,rmSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const dir=process.argv[2];if(!dir)throw Error("Supply normalized history directory");
const temporary=mkdtempSync(join(tmpdir(),"radar-pattern-replay-"));
const root=fileURLToPath(new URL("../",import.meta.url));
try{
 execFileSync(process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"--target","es2022","--module","commonjs","--moduleResolution","node","--skipLibCheck","--strict","--outDir",temporary,join(root,"src/lib/market/pattern-replay.ts"),join(root,"src/lib/market/momentum-paper-engine.ts"),join(root,"src/lib/market/momentum-scan-slot.ts")],{cwd:root,stdio:["ignore","inherit","inherit"]});
 const require=createRequire(import.meta.url);
 const {replayPatternSession,summarizeMarks,forwardMark,EVALUATION_HORIZONS}=require(join(temporary,"market/pattern-replay.js"));
 const {PATTERN_NAMES}=require(join(temporary,"market/classical-patterns.js"));
 const {analyzeClosedBars}=require(join(temporary,"market/momentum-paper-engine.js"));
 const {regularSessionBounds}=require(join(temporary,"market/momentum-scan-slot.js"));
 const names=[...new Set(readdirSync(dir).filter(f=>/^\d{4}-\d{2}-\d{2}-(iex|sip)-[A-Z][A-Z0-9.-]*\.json$/.test(f)).map(f=>f.replace("-sip-","-iex-")))].sort();
 const patternRows=[],strategyRows=[],coverage=[];let expected=0,iex=0,sip=0;
 const warmups=new Map();
 for(const file of names){
  const [,date,symbol]=file.match(/^(\d{4}-\d{2}-\d{2})-iex-(.+)\.json$/);
  const b=regularSessionBounds(date);if(!b)throw Error("Invalid session");
  const a=existsSync(join(dir,file))?JSON.parse(readFileSync(join(dir,file),"utf8")):[],referenceFile=join(dir,file.replace("-iex-","-sip-"));
  if(!existsSync(referenceFile))throw Error("Missing reference history "+file);
  const r=JSON.parse(readFileSync(referenceFile,"utf8"));
  const minutes=(b.end-b.start)/60000; expected+=minutes;iex+=a.length;sip+=r.length;
  coverage.push({date,symbol,expected:minutes,iex:a.length,sip:r.length});
  patternRows.push(...replayPatternSession(a,r,b.start,b.end));
  const used=new Set();
  for(const bar of a){
   const now=Date.parse(bar.timestamp)+60000;
   const f=analyzeClosedBars(a,warmups.get(symbol)??[],new Date(b.start).toISOString(),now);
   if(!f||Date.parse(f.closedAt)!==now)continue;
   for(const direction of ["bullish","bearish"])for(const id of f[direction]){
    const key=id+":"+direction;if(used.has(key))continue;used.add(key);
    strategyRows.push({id,direction,marks:EVALUATION_HORIZONS.map(h=>forwardMark(r,now,h))});
   }
  }
  warmups.set(symbol,a);
 }
 const summary=rows=>EVALUATION_HORIZONS.map((minutes,i)=>({minutes,...summarizeMarks(rows.map(r=>({direction:r.direction,mark:r.marks[i]})))}));
 const result={dates:[...new Set(coverage.map(r=>r.date))],symbols:[...new Set(coverage.map(r=>r.symbol))].sort(),expected,iex,sip,coverage,
  patterns:Object.keys(PATTERN_NAMES).map(id=>({id,frames:[1,5].map(minutes=>({minutes,results:summary(patternRows.filter(r=>r.id===id&&r.minutes===minutes))}))})),
  strategies:["volume-breakout","ema-pullback","fair-value-gap","liquidity-sweep","macd-cross"].map(id=>({id,results:summary(strategyRows.filter(r=>r.id===id))})),
  overall:summary(patternRows)};
 console.log(JSON.stringify(result,null,2));
}finally{rmSync(temporary,{recursive:true,force:true});}
