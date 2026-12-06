/** Offline research only. Input: normalized IEX minute files YYYY-MM-DD-SYMBOL.json. */
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,readdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const directory=process.argv[2];if(!directory)throw Error("Supply licensed normalized minute history directory");
const root=fileURLToPath(new URL("../",import.meta.url)),temp=mkdtempSync(join(tmpdir(),"radar-tech-"));
try{
 execFileSync(process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"--target","es2022","--module","commonjs","--moduleResolution","node","--skipLibCheck","--strict","--rootDir",join(root,"src/lib"),"--outDir",temp,join(root,"src/lib/market/technical-replay.ts"),join(root,"src/lib/market/momentum-scan-slot.ts")],{cwd:root,stdio:["ignore","inherit","inherit"]});
 const require=createRequire(import.meta.url);
 const {replayTechnicalSession,TECHNICAL_HORIZONS}=require(join(temp,"market/technical-replay.js"));
 const {regularSessionBounds}=require(join(temp,"market/momentum-scan-slot.js"));
 const files=readdirSync(directory).filter(f=>/^\d{4}-\d{2}-\d{2}-[A-Z][A-Z0-9.-]*\.json$/.test(f)).sort();
 const sessions=files.map(file=>{const date=file.slice(0,10),symbol=file.slice(11,-5),bars=JSON.parse(readFileSync(join(directory,file),"utf8"));return {date,symbol,bars};});
 const dates=[...new Set(sessions.map(s=>s.date))].sort();if(dates.length<3)throw Error("At least three session dates required");
 const boundaries=Object.fromEntries(dates.map(d=>{const b=regularSessionBounds(d);if(!b)throw Error("Unknown regular session "+d);return [d,{start:new Date(b.start).toISOString(),end:new Date(b.end).toISOString()}];}));
 for(const s of sessions){const {start,end}=boundaries[s.date];if(!Array.isArray(s.bars)||s.bars.some((b,i)=>Date.parse(b.timestamp)<Date.parse(start)||Date.parse(b.timestamp)>=Date.parse(end)||(i>0&&Date.parse(b.timestamp)<=Date.parse(s.bars[i-1].timestamp))))throw Error("Invalid session "+s.date+" "+s.symbol);}
 const split=Math.ceil(dates.length*.6),holdout=dates.slice(split);
 const summaries=[];
 for(const costBpsPerSide of [12,25]){
  const events=sessions.flatMap(s=>replayTechnicalSession(s.bars,{symbol:s.symbol,sessionStart:boundaries[s.date].start,feed:"iex",assumedSpreadBps:20,costBpsPerSide}).map(e=>({...e,date:s.date})));
  const summarize=(subset,horizon)=>{
   const returns=subset.flatMap(e=>e.outcomes[String(horizon)]?[e.outcomes[String(horizon)].netReturnPct]:[]);
   const wins=returns.filter(x=>x>0),losses=returns.filter(x=>x<0),gains=wins.reduce((a,b)=>a+b,0),loss=Math.abs(losses.reduce((a,b)=>a+b,0));
   return {horizon,events:subset.length,observations:returns.length,winRatePct:returns.length?wins.length/returns.length*100:null,expectancyPct:returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:null,profitFactor:loss>0?gains/loss:null};
  };
  for(const set of ["development","holdout"]){
   const subset=events.filter(e=>holdout.includes(e.date)===(set==="holdout"));
   const groups=["all","early","developing","confirmed","strong"].map(stage=>({stage,metrics:TECHNICAL_HORIZONS.map(h=>summarize(stage==="all"?subset:subset.filter(e=>e.stage===stage),h))}));
   summaries.push({costBpsPerSide,set,events:subset.length,stages:Object.fromEntries(["early","developing","confirmed","strong"].map(stage=>[stage,subset.filter(e=>e.stage===stage).length])),groups});
  }
 }
 console.log(JSON.stringify({version:"technical-v1-episode-v2",feed:"Alpaca IEX historical minute bars (split adjusted)",symbols:[...new Set(sessions.map(s=>s.symbol))].sort(),dates,developmentDates:dates.slice(0,split),holdoutDates:holdout,sessionCount:sessions.length,observedMinutes:sessions.reduce((n,s)=>n+s.bars.length,0),expectedMinutes:sessions.reduce((n,s)=>n+(Date.parse(boundaries[s.date].end)-Date.parse(boundaries[s.date].start))/60000,0),assumedSpreadBps:20,summaries,limitations:["Historical quote spreads, halts, borrow, fees and market impact not observed; spread and friction are modeled.","One confirmed entry per episode; horizon windows may overlap and are not portfolio P&L.","Contiguous full-session data required for technical confirmation; partial IEX coverage can block the stage.","Small fixed cohort and short sample; no tuning, promotion or predictive probability claim."]},null,2));
}finally{rmSync(temp,{recursive:true,force:true});}
