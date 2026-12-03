/** Offline reference agreement; not hand-labelled patterns or actionable forecasts. */
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const dir=process.argv[2];if(!dir)throw Error("Supply normalized history directory");
const root=fileURLToPath(new URL("../",import.meta.url)),temp=mkdtempSync(join(tmpdir(),"radar-reference-"));
const dates=["2026-10-26","2026-10-27","2026-10-28","2026-10-29","2026-10-30","2026-11-02","2026-11-03","2026-11-04","2026-11-05","2026-11-06","2026-11-09","2026-11-10","2026-11-11","2026-11-12","2026-11-13","2026-11-16","2026-11-17","2026-11-18","2026-11-19","2026-11-20"],symbols=["AAPL","AMD","AMZN","ARQQ","BTQ","IONQ","LAES","MSFT","NVDA","QXL","RETO","TSLA"];
try{
 execFileSync(process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"--target","es2022","--module","commonjs","--moduleResolution","node","--skipLibCheck","--strict","--outDir",temp,...["stage-reference-benchmark","momentum-engine","momentum-baseline","momentum-input","momentum-scan-slot"].map(n=>join(root,"src/lib/market/"+n+".ts"))],{cwd:root,stdio:["ignore","inherit","inherit"]});
 const require=createRequire(import.meta.url),load=n=>require(join(temp,"market/"+n+".js"));
 const {summarizeStageAgreement}=load("stage-reference-benchmark"),{assessMomentum}=load("momentum-engine"),{computeMomentumBaseline}=load("momentum-baseline"),{buildMomentumInput}=load("momentum-input"),{regularSessionBounds}=load("momentum-scan-slot");
 const bounds=Object.fromEntries(dates.map(d=>[d,regularSessionBounds(d)])),history={iex:{},sip:{}};
 for(const feed of ["iex","sip"])for(const date of dates)history[feed][date]=Object.fromEntries(symbols.map(s=>[s,JSON.parse(readFileSync(join(dir,date+"-"+feed+"-"+s+".json"),"utf8"))]));
 function stage(feed,date,symbol,now){
  const b=bounds[date],current=history[feed][date][symbol].filter(x=>Date.parse(x.timestamp)+60000<=now);
  const last=current.at(-1);if(!last||now-Date.parse(last.timestamp)>180000)return null;
  const prior=dates.filter(d=>d<date).slice(-7).map(d=>({sessionDate:d,sessionStartTimestamp:new Date(bounds[d].start).toISOString(),bars:history[feed][d][symbol]}));
  const daily=prior.flatMap(p=>{const volume=p.bars.reduce((s,x)=>s+x.volume,0);return volume>0?[{sessionDate:p.sessionDate,close:p.bars.at(-1).close,volume,vwap:p.bars.reduce((s,x)=>s+(x.high+x.low+x.close)/3*x.volume,0)/volume}]:[]});
  const baseline=computeMomentumBaseline(date,(Date.parse(last.timestamp)-b.start)/60000,prior,daily,{lookbackSessions:7,minimumSamples:5});
  const built=buildMomentumInput({symbol,sessionStartTimestamp:new Date(b.start).toISOString(),sessionBars:current,baseline,now:new Date(now),spreadBps:null,maxBarAgeSeconds:180});
  if(built.status!=="ok")return null;
  // Use identical scoring/risk policy for both feeds to isolate input differences.
  const a=assessMomentum(built.input);return a.eligible?a.stage:null;
 }
 const rows=[];
 for(const date of dates.slice(10))for(let now=bounds[date].start+900000;now<bounds[date].end;now+=900000)for(const symbol of symbols)rows.push({date,iex:stage("iex",date,symbol,now),sip:stage("sip",date,symbol,now)});
 console.log(JSON.stringify({method:"same-formula-cross-feed-reference-v1",dates:dates.slice(10),symbols,scope:"All fixed-cohort symbols at quarter-hour slots; regular-session daily aggregates reconstructed from minute bars; no candidate screening or quote simulation; same risk policy on both feeds.",validation:summarizeStageAgreement(rows.filter(r=>r.date<=dates[14])),holdout:summarizeStageAgreement(rows.filter(r=>r.date>=dates[15]))},null,2));
}finally{rmSync(temp,{recursive:true,force:true});}
