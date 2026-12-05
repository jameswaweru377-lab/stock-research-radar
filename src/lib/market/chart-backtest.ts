import type {ChartBar} from "./chart-intervals";
import {analyzeChart,type ChartSignal,type StructureEvent} from "./chart-analysis";
export const BACKTEST_HORIZONS=[5,15,30] as const;
export type BacktestHorizon=typeof BACKTEST_HORIZONS[number];
export type BacktestStrategy="EMA + RSI trend"|"Candlestick patterns"|"SMC structure"|"Combined confluence";
export type BacktestTrade={signalAt:string;entryAt:string;exitAt:string;direction:"long"|"short";entryPrice:number;exitPrice:number;netReturnPct:number};
export type BacktestMetrics={strategy:BacktestStrategy;horizon:BacktestHorizon;trades:number;wins:number;losses:number;winRatePct:number|null;averageReturnPct:number|null;medianReturnPct:number|null;expectancyPct:number|null;profitFactor:number|null;totalReturnPct:number|null;maxDrawdownPct:number|null;coveragePct:number;matchedBuyHoldAveragePct:number|null;firstTrade:BacktestTrade|null;lastTrade:BacktestTrade|null};
export type BacktestReport={status:"ok"|"insufficient-data";symbol?:string;bars:number;firstBar:string|null;lastBar:string|null;costBpsPerSide:number;metrics:BacktestMetrics[];message:string};
const strategies:BacktestStrategy[]=["EMA + RSI trend","Candlestick patterns","SMC structure","Combined confluence"];
const candleKinds=new Set(["Morning Star","Evening Star","Bullish Engulfing","Bearish Engulfing","Hammer","Shooting Star"]);
const structureKinds=new Set(["BOS","CHoCH","Liquidity sweep","Bullish FVG","Bearish FVG","Bullish order block","Bearish order block"]);
function directionFor(strategy:BacktestStrategy,analysis:ChartSignal):"long"|"short"|null{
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
function metrics(strategy:BacktestStrategy,horizon:BacktestHorizon,trades:BacktestTrade[],eligible:number,costBps:number,matchedBuyHold:number[]):BacktestMetrics{
 const returns=trades.map(t=>t.netReturnPct),wins=returns.filter(v=>v>0),losses=returns.filter(v=>v<0),grossWin=wins.reduce((a,b)=>a+b,0),grossLoss=Math.abs(losses.reduce((a,b)=>a+b,0));
 let equity=1,peak=1,maxDrawdown=0;for(const r of returns){equity*=1+r/100;peak=Math.max(peak,equity);maxDrawdown=Math.max(maxDrawdown,(peak-equity)/peak*100);}
 return {strategy,horizon,trades:trades.length,wins:wins.length,losses:losses.length,winRatePct:returns.length?wins.length/returns.length*100:null,averageReturnPct:returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:null,medianReturnPct:median(returns),expectancyPct:returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:null,profitFactor:grossLoss>0?grossWin/grossLoss:grossWin>0?null:null,totalReturnPct:(equity-1)*100,maxDrawdownPct:trades.length?maxDrawdown:null,coveragePct:eligible?trades.length/eligible*100:0,matchedBuyHoldAveragePct:matchedBuyHold.length?matchedBuyHold.reduce((a,b)=>a+b,0)/matchedBuyHold.length:null,firstTrade:trades[0]??null,lastTrade:trades.at(-1)??null};
}
export function runChartBacktest(input:ChartBar[],options:{horizons?:readonly BacktestHorizon[];costBpsPerSide?:number}={}):BacktestReport{
 const horizons=options.horizons??BACKTEST_HORIZONS,cost=options.costBpsPerSide??6;
 const bars=Array.isArray(input)?input.slice(0,-1):[];
 const valid=bars.length>=40&&bars.every((b,i)=>Number.isFinite(Date.parse(b.timestamp))&&[b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)&&b.open>0&&b.low>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&b.volume>=0&&(i===0||Date.parse(b.timestamp)>Date.parse(bars[i-1].timestamp)));
 const empty=(message:string):BacktestReport=>({status:"insufficient-data",bars:bars.length,firstBar:bars[0]?.timestamp??null,lastBar:bars.at(-1)?.timestamp??null,costBpsPerSide:cost,metrics:[],message});
 if(!valid)return empty("At least 40 ordered, valid OHLCV bars are required. The newest bar is excluded.");
 if(!Number.isFinite(cost)||cost<0||cost>100)return empty("Trading cost must be between 0 and 100 basis points per side.");
 const eligible=Math.max(0,bars.length-40-Math.max(...horizons));
 const collected:BacktestMetrics[]=[];
 for(const horizon of horizons){
  for(const strategy of strategies){
   const trades:BacktestTrade[]=[],buyHold:number[]=[];let nextEntry=40;
   for(let i=40;i<bars.length-horizon;i++){
    if(i<nextEntry)continue;
    const analysis=analyzeChart(bars.slice(0,i+1),true,false),direction=directionFor(strategy,analysis);
    if(!direction)continue;
    const entryBar=bars[i+1],exitBar=bars[i+horizon],slip=cost/10000;
    const entry=direction==="long"?entryBar.open*(1+slip):entryBar.open*(1-slip);
    const exit=direction==="long"?exitBar.close*(1-slip):exitBar.close*(1+slip);
    if(!Number.isFinite(entry)||!Number.isFinite(exit)||entry<=0)continue;
    const netReturnPct=(direction==="long"?(exit/entry-1):(entry/exit-1))*100;
    const marketReturn=(exitBar.close/entryBar.open-1)*100;
    trades.push({signalAt:analysis.asOf??bars[i].timestamp,entryAt:entryBar.timestamp,exitAt:exitBar.timestamp,direction,entryPrice:entry,exitPrice:exit,netReturnPct});
    buyHold.push(marketReturn);nextEntry=i+horizon+1;
   }
   collected.push(metrics(strategy,horizon,trades,eligible,cost,buyHold));
  }
 }
 return {status:"ok",bars:bars.length,firstBar:bars[0].timestamp,lastBar:bars.at(-1)!.timestamp,costBpsPerSide:cost,metrics:collected,message:"Historical simulation only. Signals are evaluated at bar close, entered at the next bar open, and exited after the selected number of observed bars. The newest input bar is excluded. Costs model adverse execution on both sides. No stop-loss, market impact, halt or borrow costs are modeled."};
}
