import fs from "node:fs/promises";
import path from "node:path";
import {registerHooks,stripTypeScriptTypes} from "node:module";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {readResearchSession,canFill,localTime,RESEARCH_EXCLUDED,adjustBar} from "./research-cache-reader.mjs";
import {spearman} from "./four-year-validation.mjs";
import {runSymbolPool,workerRoot,isMainThread} from "./research-symbol-pool.mjs";
const market=new URL("../src/lib/market/",import.meta.url);
const patched=new Set(["momentum-engine.ts","momentum-input.ts","momentum-baseline.ts"]);
registerHooks({
 resolve(spec,context,next){if(context.parentURL?.startsWith(market.href)&&spec.startsWith(".")&&!path.extname(spec))return {url:new URL(spec+".ts",context.parentURL).href,shortCircuit:true};return next(spec,context)},
 load(url,context,next){if(url.startsWith(market.href)&&url.endsWith(".ts")){let source= requireSource(url);return {format:"module",source:stripTypeScriptTypes(source,{mode:"strip"}),shortCircuit:true}}return next(url,context)}
});
function requireSource(url){let source=readFileSync(fileURLToPath(url),"utf8");if(patched.has(path.basename(fileURLToPath(url)))){let from="Number.isSafeInteger(bar.volume) && bar.volume > 0";assert(source.includes(from),"Research adapter source drift");source=source.replace(from,'Number.isFinite(bar.volume) && (bar.volume > 0 || (bar.volume === 0 && (bar as MomentumBar & {synthetic?:boolean}).synthetic === true))')}return source}
import {readFileSync} from "node:fs";
const {analyzeChart}=await import(new URL("chart-analysis.ts",market));
const {assessTechnicalSignal}=await import(new URL("technical-signals.ts",market));
const {assessMomentum}=await import(new URL("momentum-engine.ts",market));
const {buildMomentumInput}=await import(new URL("momentum-input.ts",market));
const {computeMomentumBaseline}=await import(new URL("momentum-baseline.ts",market));
const {atr}=await import(new URL("chart-tools.ts",market));
const h=[5,15,30,60,"close"],models=["chart-analysis","momentum-engine","technical-signals"];
const asChart=x=>({timestamp:x.adjusted.t,open:x.adjusted.o,high:x.adjusted.h,low:x.adjusted.l,close:x.adjusted.c,volume:x.adjusted.v,synthetic:x.adjusted.synthetic===true});
function outcomes(rows,i,horizon){let a=rows[i+1],j=horizon==="close"?rows.length-1:i+horizon,b=rows[j];if(!a||!b||j<=i)return null;if(!canFill(a.raw)||!canFill(b.raw)||Date.parse(b.raw.t)-Date.parse(a.raw.t)!==(j-i-1)*60000)return null;return (b.adjusted.c/a.adjusted.o-1)*100}
function score(bars,day,history,daily,symbol,start,diagnostic=true){let now=new Date(Date.parse(bars.at(-1).timestamp)+60000),a=analyzeChart(bars,true,false),x=diagnostic?assessTechnicalSignal({bars,observedAt:now.toISOString(),position:"flat",feed:"sip",spreadBps:null,sessionStart:start,priorDailyCloses:daily}):null;let elapsed=(Date.parse(bars.at(-1).timestamp)-Date.parse(start))/60000;let m=null;if((elapsed+1)%15===0){let base=computeMomentumBaseline(day,elapsed,history,daily),z=buildMomentumInput({symbol,sessionStartTimestamp:start,sessionBars:bars,baseline:base,now,spreadBps:null});m=z.status==="ok"?assessMomentum({...z.input,liquidityCoverage:"consolidated"}):null;}return {"chart-analysis":a.score,"technical-signals":x&&bars.length>=60?x.bullishScore-x.bearishScore:null,"momentum-engine":m?.score??null,actions:{"chart-analysis":a.tradePlan.stage==="confirmed"?(a.tradePlan.action==="BUY"?1:a.tradePlan.action==="SELL"?-1:0):0,"technical-signals":x?.action?(x.direction==="bullish"?1:-1):0,"momentum-engine":m?.eligible?(["early-momentum","confirmed-breakout"].includes(m.stage)?1:m.stage==="momentum-reversal"?-1:0):0}}}
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
function aggregate(){return {n:0,missing:0,ic:[],bins:new Map()}}
function add(a,s,r){if(!Number.isFinite(s)||r===null){a.missing++;return}a.n++;let b=a.bins.get(s)??{n:0,positive:0,sum:0};b.n++;b.positive+=r>0;b.sum+=r;a.bins.set(s,b)}
function summarize(a){let bins=[...a.bins.entries()].sort((x,y)=>x[0]-y[0]),deciles=Array.from({length:10},(_,i)=>({decile:i+1,n:0,positive:0,sum:0})),cum=0;for(let [,b] of bins){let d=deciles[Math.min(9,Math.floor((cum+(b.n-1)/2)*10/a.n))];d.n+=b.n;d.positive+=b.positive;d.sum+=b.sum;cum+=b.n}return {n:a.n,missing:a.missing,meanSessionIC:mean(a.ic),ICSessions:a.ic.length,deciles:deciles.map(d=>({decile:d.decile,n:d.n,hitRate:d.n?d.positive/d.n:null,meanGross:d.n?d.sum/d.n:null})),exitMix:{horizon:a.n,unresolved:a.missing},net:null}}
async function processSymbol(root,symbol){
 let inverse=Object.fromEntries(models.map(m=>[m,{signals:0,closed:0,missing:0,gain:0,loss:0,long:0,short:0}]));let output=Object.fromEntries(models.map(m=>[m,{before:0,after:0,horizons:Object.fromEntries(h.map(k=>[k,aggregate()]))}]));
 let rawHistory=[],rawDaily=[];for(let y=2022;y<=2023;y++)for(let month=1;month<=12;month++){let m=y+"-"+String(month).padStart(2,"0"),file=path.join(root,"bars-v2",symbol,m+".json.gz"),data=await readResearchSession(file,symbol,m,{asOf:m+"-"+String(new Date(Date.UTC(y,month,0)).getUTCDate()).padStart(2,"0")});let days=new Map();for(let row of data.bars){let d=localTime(row.raw.t).date;let a=days.get(d)??[];a.push(row);days.set(d,a)}
 for(let [day,rows] of days){rows=rows.map(x=>adjustBar(symbol,x.raw,day));let b=rows.map(asChart),real=b.filter(x=>!x.synthetic),clock=localTime(b[0].timestamp).clock,start=new Date(Date.parse(b[0].timestamp)-(Number(clock.slice(0,2))*60+Number(clock.slice(3))-570)*60000).toISOString();
 let history=rawHistory.map(x=>({sessionDate:x.sessionDate,sessionStartTimestamp:x.sessionStartTimestamp,bars:x.bars.map(r=>asChart(adjustBar(symbol,r,day)))}));
 let daily=rawDaily.map(x=>{let a=adjustBar(symbol,x,day).adjusted;return {sessionDate:x.sessionDate,close:a.c,volume:a.v,vwap:a.vw}});let before=score(real,day,history.map(x=>({...x,bars:x.bars.filter(b=>!b.synthetic)})),daily,symbol,start),after=score(b,day,history,daily,symbol,start);
 for(let model of models){output[model].before+=Number(Number.isFinite(before[model]));output[model].after+=Number(Number.isFinite(after[model]))}
 let locks={};let session=Object.fromEntries(models.map(m=>[m,Object.fromEntries(h.map(k=>[k,{s:[],r:[]}]))]));
 for(let i=0;i<b.length-1;i++){let sampled=((Date.parse(b[i].timestamp)-Date.parse(start))/60000+1)%5===0;let scores=score(b.slice(0,i+1),day,history,daily,symbol,start,sampled);for(let model of models){let side=scores.actions[model];if(side&&i>=(locks[model]??0)){locks[model]=i+60;let a=inverse[model],r=outcomes(rows,i,30);a.signals++;if(r===null)a.missing++;else{let v=-side*r;a.closed++;a.gain+=Math.max(0,v);a.loss+=Math.max(0,-v);if(side<0)a.long++;else a.short++}}}if(sampled)for(let model of models)for(let horizon of h){if(model==="momentum-engine"&&((Date.parse(b[i].timestamp)-Date.parse(start))/60000+1)%15!==0)continue;let v=scores[model],r=outcomes(rows,i,horizon),a=output[model].horizons[horizon];add(a,v,r);if(Number.isFinite(v)&&r!==null){session[model][horizon].s.push(v);session[model][horizon].r.push(r)}}}
 for(let model of models)for(let horizon of h){let x=session[model][horizon],ic=spearman(x.s,x.r);if(ic!==null)output[model].horizons[horizon].ic.push(ic)}
 rawHistory.push({sessionDate:day,sessionStartTimestamp:start,bars:rows.map(x=>x.raw)});if(rawHistory.length>20)rawHistory.shift();let raw=rows.map(x=>x.raw),volume=raw.reduce((s,x)=>s+x.v,0),vwap=volume?raw.reduce((s,x)=>s+x.c*x.v,0)/volume:null;rawDaily.push({sessionDate:day,t:raw.at(-1).t,c:raw.at(-1).c,v:volume,vw:vwap});if(rawDaily.length>252)rawDaily.shift();
 } }
 return {inverse,output:Object.fromEntries(models.map(m=>[m,{before:output[m].before,after:output[m].after,horizons:Object.fromEntries(h.map(k=>[k,{...output[m].horizons[k],bins:[...output[m].horizons[k].bins]}]))}]))};
}
if(process.argv.includes("--self-test")){
 let rows=Array.from({length:65},(_,i)=>({raw:{t:new Date(Date.parse("2022-01-03T14:30:00Z")+i*60000).toISOString(),v:10},adjusted:{t:new Date(Date.parse("2022-01-03T14:30:00Z")+i*60000).toISOString(),o:100,h:101,l:99,c:100+i/100,v:10}}));assert(Number.isFinite(outcomes(rows,0,5)));rows[1].raw.synthetic=true;assert.equal(outcomes(rows,0,5),null);
 let bars=rows.map(asChart),out=score(bars,"2022-01-03",[],[],"AAPL",bars[0].timestamp);assert(Number.isFinite(out["chart-analysis"]));assert(Number.isFinite(out["technical-signals"]));assert.equal(out["momentum-engine"],null);assert.equal(atr(bars).length,65);console.log("PASS: actual research engine imports, chart and technical scores, synthetic fill rejection, unavailable momentum baseline");
}else{
 let root=workerRoot();assert(root,"Supply cache root");assert(!process.argv.includes("--test"),"Development only");
 let manifest=JSON.parse(await fs.readFile(new URL("./sip-four-year-pit-manifest.json",import.meta.url))),symbols=manifest.selection.map(x=>x.symbol).filter(x=>!RESEARCH_EXCLUDED.has(x)&&x!=="SPY");
 let parts=await runSymbolPool(import.meta.url,root,symbols,processSymbol);if(isMainThread){
 let inverse=Object.fromEntries(models.map(m=>[m,{signals:0,closed:0,missing:0,gain:0,loss:0,long:0,short:0}]));let output=Object.fromEntries(models.map(m=>[m,{before:0,after:0,horizons:Object.fromEntries(h.map(k=>[k,aggregate()]))}]));
 for(let part of parts)for(let model of models){let p=part.output[model],a=output[model];a.before+=p.before;a.after+=p.after;for(let key of Object.keys(inverse[model]))inverse[model][key]+=part.inverse[model][key];for(let horizon of h){let src=p.horizons[horizon],dst=a.horizons[horizon];dst.n+=src.n;dst.missing+=src.missing;dst.ic.push(...src.ic);for(let [score,b] of src.bins){let d=dst.bins.get(score)??{n:0,positive:0,sum:0};d.n+=b.n;d.positive+=b.positive;d.sum+=b.sum;dst.bins.set(score,d)}}}
 let inverseSummary=Object.fromEntries(models.map(m=>{let a=inverse[m];return [m,{...a,grossMean:a.closed?(a.gain-a.loss)/a.closed:null,grossPF:a.loss?a.gain/a.loss:null,net:null,qualified:false}]}));let report={candidateC:{scope:"gross fixed 30-minute inverse of prior website replay action; 60-minute nonoverlap; no spread inputs, technical action gate fails closed; no qualification",models:inverseSummary},scope:"development 2022–2023; five-minute baseline observations, one-minute execution and Candidate C detection; gross score diagnostics only; no quotes supplied; momentum evaluated at 15-minute cadence; scores are not trade eligibility",acceptance:"finite end-of-session score before/after synthetic gaps, not trade eligibility",models:Object.fromEntries(models.map(m=>[m,{before:output[m].before,after:output[m].after,horizons:Object.fromEntries(h.map(k=>[k,summarize(output[m].horizons[k])]))}]))};await fs.writeFile(path.join(root,"development-baseline-summary.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
 }
}
