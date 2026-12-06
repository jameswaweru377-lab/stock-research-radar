// Test-only prospective collection. No orders, no UI signals, no stock inference.
// Run with Node 24 and existing Alpaca credentials. A single request per minute.
import {mkdir,readFile,writeFile,rename} from "node:fs/promises";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {sma,ema,rsi,bollinger,macd} from "../src/lib/market/chart-tools.ts";
import {analyzeChart} from "../src/lib/market/chart-analysis.ts";
import {riskObservation} from "../src/lib/market/confirmed-risk.ts";
const minute=60000,day=86400000,horizons=[15,30,60];
export function readings(rows,now){
 const end=Math.floor(now/minute)*minute;
 const closed=rows.filter(b=>Date.parse(b.t)<end).sort((a,b)=>Date.parse(a.t)-Date.parse(b.t));
 const current=closed.at(-1);
 if(!current||Date.parse(current.t)!==end-minute)return null;
 const chart=closed.map(b=>({timestamp:b.t,open:b.o,high:b.h,low:b.l,close:b.c,volume:b.v}));
 const closes=chart.map(b=>b.close),last=current.c;
 const position=v=>v==null?null:last>v?"above":last<v?"below":"equal";
 const bb=bollinger(closes),lo=bb.lower.at(-1),hi=bb.upper.at(-1);
 const risk=riskObservation(closed,Math.floor(now/day)*day,now,true);
 return {t:current.t,close:last,sma20:position(sma(closes,20).at(-1)),ema20:position(ema(closes,20).at(-1)),ema50:position(ema(closes,50).at(-1)),bbPercentB:lo!=null&&hi!=null&&hi>lo?(last-lo)/(hi-lo):null,rsi:rsi(closes).at(-1)??null,macdHist:macd(closes).histogram.at(-1)??null,context:analyzeChart(chart,true,false).events.map(e=>e.kind),risk:{B:risk.researchB,C:null,F:risk.flags.F},coveragePct:risk.coveragePct,returns:{}};
}
export function resolveRows(observations,bars){
 const map=new Map(bars.map(b=>[Date.parse(b.t),b.c]));
 for(const row of observations)for(const h of horizons){
  const close=map.get(Date.parse(row.t)+h*minute);
  if(close!=null&&row.returns[h]==null)row.returns[h]=100*(close/row.close-1);
 }
}
export function summarize(rows){
 const groups={sma20Above:r=>r.sma20==="above",ema20Above:r=>r.ema20==="above",ema50Above:r=>r.ema50==="above",bbAbove:r=>r.bbPercentB!=null&&r.bbPercentB>1,bbBelow:r=>r.bbPercentB!=null&&r.bbPercentB<0,rsiAbove70:r=>r.rsi!=null&&r.rsi>70,rsiBelow30:r=>r.rsi!=null&&r.rsi<30,macdPositive:r=>r.macdHist!=null&&r.macdHist>0,riskB:r=>r.risk.B===true,riskF:r=>r.risk.F===true};
 for(const name of ["BOS","CHoCH","Liquidity sweep","Bullish FVG","Bearish FVG","Bullish order block","Bearish order block","Morning Star","Evening Star","Bullish Engulfing","Bearish Engulfing","Hammer","Shooting Star","Doji"])groups["context: "+name]=r=>r.context.includes(name);
 const stats=(rs,h)=>{const v=rs.map(r=>r.returns[h]).filter(Number.isFinite);return {n:v.length,positiveRate:v.length?v.filter(x=>x>0).length/v.length:null,meanReturnPct:v.length?v.reduce((a,b)=>a+b,0)/v.length:null};};
 return {label:"Exploratory BTC-only observations; overlapping outcomes, no validated edge; do not transfer to stocks.",observations:rows.length,horizons:Object.fromEntries(horizons.map(h=>{const base=stats(rows,h);return [h,{base,missing:rows.length-base.n,groups:Object.fromEntries(Object.entries(groups).map(([name,fn])=>{const on=stats(rows.filter(fn),h);return [name,{...on,excessPositiveRate:on.positiveRate==null||base.positiveRate==null?null:on.positiveRate-base.positiveRate}];}))}];}))};
}
async function main(){
 const root=process.argv[2];if(!root)throw Error("Usage: node scripts/research-btc-forward.mjs <output-directory>");
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;if(!key||!secret)throw Error("Set Alpaca credentials in environment.");
 await mkdir(root,{recursive:true});const path=join(root,"btc-forward-observations.json");
 let rows=[];try{rows=JSON.parse(await readFile(path,"utf8"));}catch{}
 const metadataPath=join(root,"btc-forward-run.json");
 let begin=Date.now();
 if(process.env.BTC_FORWARD_PHASE==="resume"){
  begin=JSON.parse(await readFile(metadataPath,"utf8")).begin;
  if(!Number.isFinite(begin))throw Error("Invalid checkpoint");
 }else{
  if(rows.length)throw Error("Existing observations; use BTC_FORWARD_PHASE=resume");
  await writeFile(metadataPath,JSON.stringify({begin}));
 }
 const stop=begin+8*3600000;
 const phaseEnd=process.env.BTC_FORWARD_PHASE==="first"?begin+4*3600000:stop+3600000;
 let lastUpload=0;
 const bucket=process.env.BTC_FORWARD_R2_BUCKET;
 const prefix="btc-forward/"+new Date(begin).toISOString().replace(/[:.]/g,"-");
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 while(Date.now()<phaseEnd){
  const now=Date.now(),end=Math.floor(now/minute)*minute,open=Math.floor(now/day)*day;
  try{
   const url=new URL("https://data.alpaca.markets/v1beta3/crypto/us/bars");url.search=new URLSearchParams({symbols:"BTC/USD",timeframe:"1Min",start:new Date(Math.min(open,end-240*minute)).toISOString(),end:new Date(end-1).toISOString(),limit:"2000"}).toString();
   const response=await fetch(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret},signal:AbortSignal.timeout(15000),redirect:"error"});
   if(!response.ok)throw Error("Alpaca HTTP "+response.status);
   const data=await response.json();if(data.next_page_token)throw Error("Bounded provider history");
   const bars=data.bars?.["BTC/USD"]??[];
   if(now<stop){const observation=readings(bars,now);if(observation&&!rows.some(r=>r.t===observation.t))rows.push(observation);}
   resolveRows(rows,bars.filter(b=>Date.parse(b.t)<end));
   await writeFile(path+".tmp",JSON.stringify(rows));await rename(path+".tmp",path);
   await writeFile(join(root,"btc-forward-summary.json"),JSON.stringify(summarize(rows),null,2));
   if(bucket&&(now-lastUpload>=30*minute||now>=stop+59*minute)){
    for(const file of ["btc-forward-observations.json","btc-forward-summary.json"])execFileSync("npx",["--no-install","wrangler","r2","object","put",bucket+"/"+prefix+"/"+file,"--remote","--file",join(root,file)],{stdio:"inherit"});
    lastUpload=now;
   }
   console.log(JSON.stringify({at:new Date(now).toISOString(),observations:rows.length}));
  }catch(e){console.error(String(e.message));if(/Alpaca HTTP (401|403)/.test(String(e.message)))throw e;}
  await sleep(Math.min(Math.max(0,phaseEnd-Date.now()),Math.max(1000,(Math.floor(Date.now()/minute)+1)*minute+5000-Date.now())));
 }
 if(!rows.length)throw Error("No prospective observations collected");
}
if(process.argv[1]?.endsWith("research-btc-forward.mjs"))await main();
