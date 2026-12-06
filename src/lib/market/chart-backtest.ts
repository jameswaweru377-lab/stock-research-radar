import type {ChartBar} from "./chart-intervals";
import {analyzeChart,type ChartSignal} from "./chart-analysis";
export const BACKTEST_HORIZONS=[5,15,30] as const;
export type BacktestHorizon=typeof BACKTEST_HORIZONS[number];
export type BacktestStrategy="EMA + RSI trend"|"Candlestick patterns"|"SMC structure"|"Combined confluence";
export type BacktestTrade={signalAt:string;entryAt:string;exitAt:string;direction:"long"|"short";entryPrice:number;exitPrice:number;netReturnPct:number};
export type BacktestMetrics={period:"full-history"|"out-of-sample";strategy:BacktestStrategy;horizon:BacktestHorizon;trades:number;longTrades:number;shortTrades:number;wins:number;losses:number;winRatePct:number|null;averageReturnPct:number|null;medianReturnPct:number|null;expectancyPct:number|null;profitFactor:number|null;totalReturnPct:number|null;maxDrawdownPct:number|null;coveragePct:number;matchedBuyHoldAveragePct:number|null;firstTrade:BacktestTrade|null;lastTrade:BacktestTrade|null};
export type BacktestReport={status:"ok"|"insufficient-data";bars:number;firstBar:string|null;lastBar:string|null;outOfSampleStartsAt:string|null;costBpsPerSide:number;metrics:BacktestMetrics[];message:string};
const strategies:BacktestStrategy[]=["EMA + RSI trend","Candlestick patterns","SMC structure","Combined confluence"];
const candleKinds=new Set(["Morning Star","Evening Star","Bullish Engulfing","Bearish Engulfing","Hammer","Shooting Star"]);
const structureKinds=new Set(["BOS","CHoCH","Liquidity sweep","Bullish FVG","Bearish FVG","Bullish order block","Bearish order block"]);
export function directionForBacktest(strategy:BacktestStrategy,analysis:ChartSignal):"long"|"short"|null{
 const bullish=analysis.events.filter(e=>e.direction==="bullish"),bearish=analysis.events.filter(e=>e.direction==="bearish");
 if(strategy==="EMA + RSI trend"){
  const {ema9,ema20,rsi14}=analysis.indicators;
  if(ema9===null||ema20===null||rsi14===null)return null;
  if(ema9>ema20&&rsi14>=52&&rsi14<70)return "long";
  if(ema9<ema20&&rsi14<=48&&rsi14>30)return "short";
  return null;
 }
 if(strategy==="Candlestick patterns"){
  const up=bullish.some(e=>candleKinds.has(e.kind)),down=bearish.some(e=>candleKinds.has(e.kind));
  return up===down?null:up?"long":"short";
 }
 if(strategy==="SMC structure"){
  const up=bullish.some(e=>structureKinds.has(e.kind)),down=bearish.some(e=>structureKinds.has(e.kind));
  return up===down?null:up?"long":"short";
 }
 if(analysis.score===null||Math.abs(analysis.score)<3||analysis.bias==="neutral")return null;
 return analysis.bias==="bullish"?"long":"short";
}
function median(values:number[]){if(!values.length)return null;const s=[...values].sort((a,b)=>a-b),m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2;}
function metrics(period:"full-history"|"out-of-sample",strategy:BacktestStrategy,horizon:BacktestHorizon,trades:BacktestTrade[],eligible:number,matchedBuyHold:number[]):BacktestMetrics{
 const returns=trades.map(t=>t.netReturnPct),wins=returns.filter(v=>v>0),losses=returns.filter(v=>v<0),grossWin=wins.reduce((a,b)=>a+b,0),grossLoss=Math.abs(losses.reduce((a,b)=>a+b,0));
 let equity=1,peak=1,maxDrawdown=0;for(const r of returns){equity*=1+r/100;peak=Math.max(peak,equity);maxDrawdown=Math.max(maxDrawdown,(peak-equity)/peak*100);}
 return {period,strategy,horizon,trades:trades.length,longTrades:trades.filter(t=>t.direction==="long").length,shortTrades:trades.filter(t=>t.direction==="short").length,wins:wins.length,losses:losses.length,winRatePct:returns.length?wins.length/returns.length*100:null,averageReturnPct:returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:null,medianReturnPct:median(returns),expectancyPct:returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:null,profitFactor:grossLoss>0?grossWin/grossLoss:grossWin>0?null:null,totalReturnPct:(equity-1)*100,maxDrawdownPct:trades.length?maxDrawdown:null,coveragePct:eligible?trades.length/eligible*100:0,matchedBuyHoldAveragePct:matchedBuyHold.length?matchedBuyHold.reduce((a,b)=>a+b,0)/matchedBuyHold.length:null,firstTrade:trades[0]??null,lastTrade:trades.at(-1)??null};
}
export function runChartBacktest(input:ChartBar[],options:{horizons?:readonly BacktestHorizon[];costBpsPerSide?:number}={}):BacktestReport{
 const horizons=options.horizons??BACKTEST_HORIZONS,cost=options.costBpsPerSide??6;
 const bars=Array.isArray(input)?input.slice(0,-1):[];
 const valid=bars.length>=80&&bars.every((b,i)=>Number.isFinite(Date.parse(b.timestamp))&&[b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)&&b.open>0&&b.low>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&b.volume>=0&&(i===0||Date.parse(b.timestamp)>Date.parse(bars[i-1].timestamp)));
 const splitIndex=Math.floor(bars.length*.7),splitBar=bars[splitIndex]??null;
 const empty=(message:string):BacktestReport=>({status:"insufficient-data",bars:bars.length,firstBar:bars[0]?.timestamp??null,lastBar:bars.at(-1)?.timestamp??null,outOfSampleStartsAt:splitBar?.timestamp??null,costBpsPerSide:cost,metrics:[],message});
 if(!valid)return empty("At least 80 ordered, valid OHLCV bars are required. The newest bar is excluded.");
 if(!Number.isFinite(cost)||cost<0||cost>100)return empty("Execution friction must be between 0 and 100 basis points per side.");
 if(!horizons.length||horizons.some(h=>![5,15,30].includes(h)))return empty("Unsupported backtest horizon.");
 const collected:BacktestMetrics[]=[];
 const minHorizon=Math.min(...horizons),analyses=new Map<number,ChartSignal>();
 for(let i=40;i<=bars.length-minHorizon-1;i++)analyses.set(i,analyzeChart(bars.slice(0,i+1),true,false));
 const simulate=(strategy:BacktestStrategy,horizon:BacktestHorizon,startAt:number,period:"full-history"|"out-of-sample")=>{
  const trades:BacktestTrade[]=[],buyHold:number[]=[];let nextSignal=startAt;
  const first=Math.max(40,startAt),last=bars.length-horizon-1,eligible=Math.max(0,last-first+1);
  for(let i=first;i<=last;i++){
   if(i<nextSignal)continue;
   // Historical bars are closed. The signal is calculated only with data available through bar i.
   const analysis=analyses.get(i);if(!analysis)continue;const direction=directionForBacktest(strategy,analysis);
   if(!direction)continue;
   const entryBar=bars[i+1],exitBar=bars[i+horizon],slip=cost/10000;
   const entry=direction==="long"?entryBar.open*(1+slip):entryBar.open*(1-slip);
   const exit=direction==="long"?exitBar.close*(1-slip):exitBar.close*(1+slip);
   if(!Number.isFinite(entry)||!Number.isFinite(exit)||entry<=0)continue;
   const netReturnPct=(direction==="long"?(exit/entry-1):((entry-exit)/entry))*100;
   const benchmarkEntry=entryBar.open*(1+slip),benchmarkExit=exitBar.close*(1-slip);
   const marketReturn=(benchmarkExit/benchmarkEntry-1)*100;
   trades.push({signalAt:analysis.asOf??bars[i].timestamp,entryAt:entryBar.timestamp,exitAt:exitBar.timestamp,direction,entryPrice:entry,exitPrice:exit,netReturnPct});
   buyHold.push(marketReturn);nextSignal=i+horizon;
  }
  return metrics(period,strategy,horizon,trades,eligible,buyHold);
 };
 for(const horizon of horizons)for(const strategy of strategies){
  collected.push(simulate(strategy,horizon,40,"full-history"));
  collected.push(simulate(strategy,horizon,splitIndex,"out-of-sample"));
 }
 return {status:"ok",bars:bars.length,firstBar:bars[0].timestamp,lastBar:bars.at(-1)!.timestamp,outOfSampleStartsAt:splitBar?.timestamp??null,costBpsPerSide:cost,metrics:collected,message:"Chronological simulation. The first 70% is the development period and the final 30% is a held-out out-of-sample period. Signals use only bars available at signal close, enter at the next bar open and exit after the selected number of observed bars. The newest input bar is excluded. Execution friction is applied adversely on entry and exit. No stop-loss, market impact, halt, borrow or short-sale availability costs are modeled."};
}
