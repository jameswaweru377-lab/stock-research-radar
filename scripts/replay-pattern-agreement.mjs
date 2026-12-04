/** Offline evaluation from local, normalized, licensed minute bars. No raw bars are published.
 * Usage: node scripts/replay-pattern-agreement.mjs <directory> <holdout-start-date>
 * Filenames: YYYY-MM-DD-iex-SYMBOL.json and YYYY-MM-DD-sip-SYMBOL.json.
 */
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,readdirSync,rmSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const dir=process.argv[2];const holdoutFrom=process.argv[3];if(!dir||!/^\d{4}-\d{2}-\d{2}$/.test(holdoutFrom??""))throw Error("Supply history directory and holdout start date");
const temporary=mkdtempSync(join(tmpdir(),"radar-pattern-replay-"));
const root=fileURLToPath(new URL("../",import.meta.url));
try{
 execFileSync(process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"--target","es2022","--module","commonjs","--moduleResolution","node","--skipLibCheck","--strict","--outDir",temporary,join(root,"src/lib/market/pattern-replay.ts"),join(root,"src/lib/market/momentum-paper-engine.ts"),join(root,"src/lib/market/momentum-scan-slot.ts")],{cwd:root,stdio:["ignore","inherit","inherit"]});
 const require=createRequire(import.meta.url);
 const {replayPatternSession,replayPatternAgreementSession,summarizeAgreementMarks,EVALUATION_HORIZONS,AGREEMENT_RULES}=require(join(temporary,"market/pattern-replay.js"));
 const {PATTERN_NAMES,PATTERN_RULE_VERSION}=require(join(temporary,"market/classical-patterns.js"));
 const {regularSessionBounds}=require(join(temporary,"market/momentum-scan-slot.js"));
 const names=[...new Set(readdirSync(dir).filter(f=>/^\d{4}-\d{2}-\d{2}-(iex|sip)-[A-Z][A-Z0-9.-]*\.json$/.test(f)).map(f=>f.replace("-sip-","-iex-")))].sort();
 const rows=[],agreements=[],coverage=[],warmups=new Map();
 for(const file of names){
  const [,date,symbol]=file.match(/^(\d{4}-\d{2}-\d{2})-iex-(.+)\.json$/);
  const b=regularSessionBounds(date);if(!b)throw Error("Invalid session "+date);
  const a=existsSync(join(dir,file))?JSON.parse(readFileSync(join(dir,file),"utf8")):[],referenceFile=join(dir,file.replace("-iex-","-sip-"));
  if(!existsSync(referenceFile))throw Error("Missing reference history "+file);
  const r=JSON.parse(readFileSync(referenceFile,"utf8"));
  coverage.push({date,symbol,expected:(b.end-b.start)/60000,iex:a.length,sip:r.length});
  rows.push(...replayPatternSession(a,r,b.start,b.end).map(x=>({...x,date,symbol})));
  agreements.push(...replayPatternAgreementSession(a,r,warmups.get(symbol)??[],b.start,b.end).map(x=>({...x,date,symbol})));
  warmups.set(symbol,a);
 }
 const summary=items=>EVALUATION_HORIZONS.map((minutes,i)=>({minutes,...summarizeAgreementMarks(items.map(r=>({direction:r.direction,mark:r.marks[i]})))}));
 const patternSummary=items=>Object.keys(PATTERN_NAMES).map(id=>({id,frames:[1,5].map(minutes=>({minutes,results:summary(items.filter(r=>r.id===id&&r.minutes===minutes))})),results:summary(items.filter(r=>r.id===id))}));
 const groups={all:()=>true,development:r=>r.date<holdoutFrom,holdout:r=>r.date>=holdoutFrom};
 const cohorts=Object.fromEntries(Object.entries(groups).map(([key,match])=>{
  const p=rows.filter(match),a=agreements.filter(match),c=coverage.filter(match);
  return [key,{windows:c.length,expected:c.reduce((s,r)=>s+r.expected,0),iex:c.reduce((s,r)=>s+r.iex,0),sip:c.reduce((s,r)=>s+r.sip,0),overall:summary(p),agreement:AGREEMENT_RULES.map(rule=>({rule,results:summary(a.filter(r=>r.rule===rule)),directions:["bullish","bearish"].map(direction=>({direction,results:summary(a.filter(r=>r.rule===rule&&r.direction===direction))}))}))}];
 }));
 if(!cohorts.development.windows||!cohorts.holdout.windows)throw Error("Both development and holdout sessions are required");
 const result={version:PATTERN_RULE_VERSION,holdoutFrom,dates:[...new Set(coverage.map(r=>r.date))],symbols:[...new Set(coverage.map(r=>r.symbol))].sort(),cohorts,patterns:patternSummary(rows.filter(groups.holdout))};
 console.log(JSON.stringify(result,null,2));
}finally{rmSync(temporary,{recursive:true,force:true});}
