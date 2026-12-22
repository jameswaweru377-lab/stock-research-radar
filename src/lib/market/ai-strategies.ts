import type {ChartBar} from "./chart-intervals";
/** Two strategies from a public AI trading contest, re-implemented on daily bars, plus Calmar ratio (CAGR / max drawdown). Research only. */
export type EquityPoint={date:string;equity:number};
export type StrategyMetrics={totalReturn:number;cagr:number|null;maxDrawdown:number;calmar:number|null};
/** One simulated fill: the day it happened and the price used. */
export type TradeLog={date:string;side:"buy"|"sell";price:number};
export type StrategyResult={next?:TradeLog["side"][];id:"grok-trend"|"gemini-dip"|"asset-hold"|"spy-hold";label:string;trades:number;equity:EquityPoint[];metrics:StrategyMetrics;log:TradeLog[]};
export type AiStrategyReport={symbol:string;from:string;to:string;costBps:number;results:StrategyResult[];verdicts:{id:"grok-trend"|"gemini-dip";text:string}[];plain:string};
type Bar={date:string;o:number;h:number;l:number;c:number};
const START=10_000,WARMUP=200,ATR_DAYS=20;

export function strategyMetrics(equity:EquityPoint[]):StrategyMetrics{
 let peak=0,drawdown=0;
 for(const p of equity){peak=Math.max(peak,p.equity);drawdown=Math.max(drawdown,1-p.equity/peak);}
 const first=equity[0],last=equity[equity.length-1];
 const years=(Date.parse(last.date)-Date.parse(first.date))/(365.25*86_400_000);
 // Under one year the annualised figure is meaningless, so Calmar is withheld.
 const cagr=years>=1?(last.equity/first.equity)**(1/years)-1:null;
 return {totalReturn:last.equity/first.equity-1,cagr,maxDrawdown:drawdown,calmar:cagr!==null&&drawdown>0?cagr/drawdown:null};
}
function prepare(bars:ChartBar[],minScored=25):Bar[]{
 const out=bars.map(b=>({date:b.timestamp.slice(0,10),o:b.open,h:b.high,l:b.low,c:b.close}));
 if(out.length<WARMUP+minScored)throw new Error("At least "+(WARMUP+minScored)+" daily bars are required.");
 out.forEach((b,i)=>{
  if(![b.o,b.h,b.l,b.c].every(n=>Number.isFinite(n)&&n>0)||b.h<Math.max(b.o,b.l,b.c)||b.l>Math.min(b.o,b.h,b.c)||(i>0&&b.date<=out[i-1].date))throw new Error("Invalid or non-chronological daily bar.");
 });
 return out;
}
function finish(id:StrategyResult["id"],label:string,trades:number,equity:EquityPoint[],log:TradeLog[]=[]):StrategyResult{return {id,label,trades,equity,metrics:strategyMetrics(equity),log};}

/** Buy and hold from the open of the first scored bar. */
export function buyAndHold(id:"asset-hold"|"spy-hold",label:string,bars:ChartBar[],costBps:number,minScored=25):StrategyResult{
 const b=prepare(bars,minScored),fee=costBps/1e4,shares=START*(1-fee)/b[WARMUP].o;
 return finish(id,label,1,[{date:b[WARMUP-1].date,equity:START},...b.slice(WARMUP).map(x=>({date:x.date,equity:shares*x.c}))],[{date:b[WARMUP].date,side:"buy",price:b[WARMUP].o}]);
}
/** Grok: three equal slices, each held while the prior close is above its 50/150/200-day average. Signal at a close, fill at the next open. No shorting, no leverage. */
export function grokTrend(bars:ChartBar[],costBps:number,symbol="QQQ",minScored=25):StrategyResult{
 const b=prepare(bars,minScored),fee=costBps/1e4,lengths=[50,150,200];
 const slices=lengths.map(()=>({cash:START/3,shares:0}));
 const sma=(i:number,n:number)=>{let s=0;for(let k=i-n+1;k<=i;k++)s+=b[k].c;return s/n;};
 const equity=[{date:b[WARMUP-1].date,equity:START}],log:TradeLog[]=[];let trades=0;
 for(let i=WARMUP;i<b.length;i++){
  slices.forEach((s,k)=>{
   const on=b[i-1].c>sma(i-1,lengths[k]);
   if(on&&s.shares===0){s.shares=s.cash*(1-fee)/b[i].o;s.cash=0;trades++;log.push({date:b[i].date,side:"buy",price:b[i].o});}
   else if(!on&&s.shares>0){s.cash=s.shares*b[i].o*(1-fee);s.shares=0;trades++;log.push({date:b[i].date,side:"sell",price:b[i].o});}
  });
  equity.push({date:b[i].date,equity:slices.reduce((t,s)=>t+s.cash+s.shares*b[i].c,0)});
 }
 return {...finish("grok-trend","Grok trend ("+symbol+")",trades,equity,log),next:slices.flatMap((s,k)=>{const on=b.at(-1)!.c>sma(b.length-1,lengths[k]);return on&&!s.shares?["buy"]:!on&&s.shares?["sell"]:[];})};
}
/**
 * Gemini: buy the dip. A day closing in the bottom fifth of its range is bought at the next open.
 * On the entry day, a close in the upper half sells at the next open; otherwise the exit comes one day later.
 * Emergency stop 2.5 x the 20-day average true range below entry. Long only, fully invested, no leverage.
 */
export function geminiDip(bars:ChartBar[],costBps:number,symbol="SPY",minScored=25):StrategyResult{
 const b=prepare(bars,minScored),fee=costBps/1e4;
 const atr=(i:number)=>{let s=0;for(let k=i-ATR_DAYS+1;k<=i;k++)s+=Math.max(b[k].h-b[k].l,Math.abs(b[k].h-b[k-1].c),Math.abs(b[k].l-b[k-1].c));return s/ATR_DAYS;};
 let cash=START,shares=0,stop=0,heldDays=0,buyNext=false,sellNext=false,trades=0;
 const log:TradeLog[]=[];
 let day="";
 const sell=(price:number)=>{cash=shares*price*(1-fee);shares=0;sellNext=false;trades++;log.push({date:day,side:"sell",price});};
 const equity=[{date:b[WARMUP-1].date,equity:START}];
 for(let i=WARMUP;i<b.length;i++){
  const x=b[i];day=x.date;
  if(sellNext&&shares>0)sell(x.o);
  if(buyNext&&shares===0){shares=cash*(1-fee)/x.o;cash=0;stop=x.o-2.5*atr(i-1);heldDays=0;trades++;log.push({date:x.date,side:"buy",price:x.o});}
  buyNext=false;
  if(shares>0&&x.l<=stop)sell(Math.min(x.o,stop));
  const position=x.h>x.l?(x.c-x.l)/(x.h-x.l):null;
  if(shares>0){
   heldDays++;
   if(heldDays>=2||(position!==null&&position>=0.5))sellNext=true;
  }else if(!sellNext&&position!==null&&position<=0.2)buyNext=true;
  equity.push({date:x.date,equity:cash+shares*x.c});
 }
 return {...finish("gemini-dip","Gemini buy-the-dip ("+symbol+")",trades,equity,log),next:sellNext?["sell"]:buyNext?["buy"]:[]};
}
const calmarText=(n:number|null)=>n===null?"unavailable":n.toFixed(2);
function verdict(name:string,s:StrategyResult,rivals:StrategyResult[]){
 const c=s.metrics.calmar;
 if(c===null||rivals.some(r=>r.metrics.calmar===null))return name+": Calmar ratio unavailable over this window (needs at least one year and a drawdown).";
 const beaten=rivals.filter(r=>c>(r.metrics.calmar as number));
 const list=rivals.map(r=>r.label+" "+calmarText(r.metrics.calmar)).join(", ");
 const head=beaten.length===rivals.length?"beats both holds":beaten.length?"beats only "+beaten[0].label:"does not beat either hold";
 return name+" Calmar "+calmarText(c)+" "+head+" ("+list+"). One window of IEX history, not a forecast.";
}
const whole=(n:number)=>(n*100).toFixed(0)+"%";
/** One plain sentence on what the Grok rule did against simply holding the same stock. */
export function plainGrok(symbol:string,grok:StrategyResult,hold:StrategyResult){
 const g=grok.metrics,h=hold.metrics;
 const fall=g.maxDrawdown<h.maxDrawdown?"Its worst fall was smaller ("+whole(g.maxDrawdown)+" vs "+whole(h.maxDrawdown)+")":"Its worst fall was not smaller ("+whole(g.maxDrawdown)+" vs "+whole(h.maxDrawdown)+")";
 const gain=g.totalReturn>=h.totalReturn?"and it made more money than holding "+symbol+" ("+whole(g.totalReturn)+" vs "+whole(h.totalReturn)+").":"but it made less money than just holding "+symbol+" ("+whole(g.totalReturn)+" vs "+whole(h.totalReturn)+").";
 return "The Grok rule steps out of "+symbol+" when its price drops below its recent averages and steps back in when it recovers. "+fall+" "+gain;
}
/** Runs both strategies on one stock, against buy-and-hold of that stock and of SPY, on the dates both share. */
export function runAiStrategies(asset:ChartBar[],spy:ChartBar[],symbol:string,costBps=15):AiStrategyReport{
 const day=(x:ChartBar)=>x.timestamp.slice(0,10);
 const spyDays=new Set(spy.map(day)),a=asset.filter(x=>spyDays.has(day(x)));
 const aDays=new Set(a.map(day)),s=spy.filter(x=>aDays.has(day(x)));
 const hold=buyAndHold("asset-hold",symbol+" hold",a,costBps),spyHold=buyAndHold("spy-hold","SPY hold",s,costBps);
 const grok=grokTrend(a,costBps,symbol),gemini=geminiDip(a,costBps,symbol);
 return {symbol,from:grok.equity[1].date,to:grok.equity[grok.equity.length-1].date,costBps,results:[grok,gemini,hold,spyHold],plain:plainGrok(symbol,grok,hold),verdicts:[
  {id:"grok-trend",text:verdict("Grok",grok,[hold,spyHold])},
  {id:"gemini-dip",text:verdict("Gemini",gemini,[hold,spyHold])},
 ]};
}
export type VideoCell={end:number;calmar:number|null;maxDrawdown:number;trades:number;/** 5th to 95th percentile of ending value over reshuffled daily returns. */range:{low:number;high:number}};
export type VideoRow={symbol:string;grok:VideoCell;gemini:VideoCell;hold:VideoCell;/** Cleared the gate: enough trades, better Calmar and no bigger fall than holding. */pass:{grok:boolean;gemini:boolean}};
export const GATE_MIN_TRADES=15;
export type VideoWindow={from:string;to:string;rows:VideoRow[]};
const day=(x:ChartBar)=>x.timestamp.slice(0,10);
/** Bootstrap: draw the strategy's own daily returns with replacement 1,000 times. Seeded, so the same data always gives the same range. */
function range(equity:EquityPoint[],runs=1000):{low:number;high:number}{
 const r=equity.slice(1).map((p,i)=>Math.log(p.equity/equity[i].equity));
 let seed=12345;
 const rand=()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};
 const ends=Array.from({length:runs},()=>{let s=0;for(let i=0;i<r.length;i++)s+=r[Math.floor(rand()*r.length)];return START*Math.exp(s);}).sort((a,b)=>a-b);
 return {low:ends[Math.floor(runs*0.05)],high:ends[Math.floor(runs*0.95)]};
}
const cell=(r:StrategyResult):VideoCell=>({end:r.equity[r.equity.length-1].equity,calmar:r.metrics.calmar,maxDrawdown:r.metrics.maxDrawdown,trades:r.trades,range:range(r.equity)});
const clears=(c:VideoCell,hold:VideoCell)=>c.trades>=GATE_MIN_TRADES&&c.calmar!==null&&hold.calmar!==null&&c.calmar>hold.calmar&&c.maxDrawdown<=hold.maxDrawdown;
/**
 * The contest's method on stocks: every rule is fixed first, scored on the years before `split`, then once on the years from `split` on.
 * The test window starts WARMUP bars early so its averages are ready on the first scored day. Each stock starts at $10,000.
 */
export function runVideoTest(bars:Record<string,ChartBar[]>,split="2021-01-01",costBps=15):{split:string;train:VideoWindow;test:VideoWindow}{
 const spy=bars.SPY;if(!spy)throw new Error("SPY history is required.");
 if(spy.findIndex(x=>day(x)>=split)<WARMUP+25)throw new Error("Not enough history before "+split+".");
 const windows=([["train",(a:ChartBar[])=>a.filter(x=>day(x)<split)],["test",(a:ChartBar[])=>{return a.slice(a.findIndex(x=>day(x)>=split)-WARMUP);}]] as const).map(([,cut])=>{
  const rows=Object.entries(bars).map(([symbol,all])=>{
   const r=runAiStrategies(cut(all),cut(spy),symbol,costBps);
   const grok=cell(r.results[0]),gemini=cell(r.results[1]),hold=cell(r.results[2]);
   return {symbol,grok,gemini,hold,pass:{grok:clears(grok,hold),gemini:clears(gemini,hold)},from:r.from,to:r.to};
  });
  return {from:rows[0].from,to:rows[0].to,rows:rows.map(({symbol,grok,gemini,hold,pass})=>({symbol,grok,gemini,hold,pass}))};
 });
 return {split,train:windows[0],test:windows[1]};
}
