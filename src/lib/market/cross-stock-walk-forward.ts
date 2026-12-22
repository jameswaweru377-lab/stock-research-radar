import {completedSessionCutoff,isResearchSession,researchSessions} from "./research-calendar";
import {modelTrade,RETURN_POLICY} from "./entry-notional";
import {historicalProxyRegimes, regimeAxes, type RegimeAxis, type SignalRegimes} from "./walk-forward-regimes";
import {simulateStrategyPortfolio,type PortfolioSettings,type PortfolioSignal} from "./strategy-portfolio";
import type {ChartBar} from "./chart-intervals";
import {analyzeChart, type ChartSignal} from "./chart-analysis";
import {BACKTEST_HORIZONS,directionForBacktest,type BacktestHorizon,type BacktestStrategy,type BacktestTrade} from "./chart-backtest";

export type WalkForwardTrade=BacktestTrade&{symbol:string;fold:number};
export type SymbolWalkForwardMetric={symbol:string;bars:number;trades:number;winRatePct:number|null;averageReturnPct:number|null;totalReturnPct:number|null};
export type WalkForwardMetric={
 strategy:BacktestStrategy;horizon:BacktestHorizon;folds:number;trades:number;symbolsWithTrades:number;symbolsTested:number;
 wins:number;losses:number;winRatePct:number|null;averageReturnPct:number|null;medianReturnPct:number|null;
 expectancyPct:number|null;profitFactor:number|null;totalReturnPct:number|null;maxDrawdownPct:number|null;
/** The last completed bar this holding period could take a signal on, and the exit that would follow. */
 opportunities:number;skippedGaps:number;lastSignalAt:string|null;lastExitAt:string|null;
 positiveFolds:number;positiveFoldPct:number|null;positiveSymbols:number;positiveSymbolPct:number|null;
 matchedBuyHoldAveragePct:number|null;coveragePct:number;lowSample:boolean;
 symbolBreakdown:SymbolWalkForwardMetric[];
 confluenceBreakdown:ConfluenceMetric[];
 regimeBreakdown:Record<RegimeAxis, ConfluenceMetric[]>|null;
 portfolio:ReturnType<typeof simulateStrategyPortfolio>|null;
};
export type CrossStockWalkForwardReport={returnPolicy:typeof RETURN_POLICY;
 status:"ok"|"insufficient-data";source:"Alpaca IEX";timeframe:"1Day";barsPerSymbol:number;
 foldDates:{start:string;end:string}[];symbolsRequested:number;symbolsTested:number;symbolsSkipped:{symbol:string;reason:string}[];
 firstBar:string|null;lastBar:string|null;folds:5;warmupPct:50;testFoldPct:10;
 costBpsPerSide:number;metrics:WalkForwardMetric[];message:string;
};
type TradeWithBenchmark=WalkForwardTrade&{benchmarkReturnPct:number};
type ConfluenceTrade=TradeWithBenchmark&{supporting:number;opposing:number;relativeVolume:number|null};
type ConfluenceMetric={label:string;trades:number;averageReturnPct:number|null;matchedExcessPct:number|null};
const standaloneStrategies:BacktestStrategy[]=["EMA + RSI trend","Candlestick patterns","SMC structure"];

function averageTradeReturns(label:string, trades:TradeWithBenchmark[]):ConfluenceMetric{
 return {
  label,
  trades:trades.length,
  averageReturnPct:trades.length?trades.reduce((sum,trade)=>sum+trade.netReturnPct,0)/trades.length:null,
  matchedExcessPct:trades.length?trades.reduce((sum,trade)=>sum+trade.netReturnPct-trade.benchmarkReturnPct,0)/trades.length:null,
 };
}

function summarizeRegimes(trades:TradeWithBenchmark[],observations:Map<string,SignalRegimes>){
 const summarizeAxis=(axis:RegimeAxis)=>regimeAxes[axis].map(label=>averageTradeReturns(label,
  trades.filter(trade=>(observations.get(trade.signalAt.slice(0,10))?.[axis]??"Unavailable")===label)
 ));
 return {Trend:summarizeAxis("Trend"),Volatility:summarizeAxis("Volatility"),Volume:summarizeAxis("Volume")};
}

function summarizeConfluence(trades:ConfluenceTrade[]):ConfluenceMetric[]{
 const groups: [string, (trade:ConfluenceTrade)=>boolean][]=[
  ["No standalone rules agree", trade=>trade.supporting===0],
  ["One standalone rule agrees", trade=>trade.supporting===1],
  ["Two or three standalone rules agree", trade=>trade.supporting>=2],
  ["At least one standalone rule opposes", trade=>trade.opposing>0],
  ["No standalone rule opposes", trade=>trade.opposing===0],
  ["Relative volume below 1.5×", trade=>trade.relativeVolume!==null&&trade.relativeVolume<1.5],
  ["Relative volume at least 1.5×", trade=>trade.relativeVolume!==null&&trade.relativeVolume>=1.5],
  ["Relative volume unavailable", trade=>trade.relativeVolume===null],
  ["Long", trade=>trade.direction==="long"],
  ["Short", trade=>trade.direction==="short"],
 ];
 return groups.map(([label, includes])=>averageTradeReturns(label,trades.filter(includes)));
}

function describeConfluenceTrade(trade:TradeWithBenchmark,analysis:ChartSignal):ConfluenceTrade{
 const directions=standaloneStrategies.map(strategy=>directionForBacktest(strategy,analysis));
 return {
  ...trade,
  supporting:directions.filter(direction=>direction===trade.direction).length,
  opposing:directions.filter(direction=>direction!==null&&direction!==trade.direction).length,
  relativeVolume:analysis.indicators.relativeVolume,
 };
}
const strategies:BacktestStrategy[]=["EMA + RSI trend","Candlestick patterns","SMC structure","Combined confluence"];
const median=(values:number[])=>{if(!values.length)return null;const sorted=[...values].sort((a,b)=>a-b),m=Math.floor(sorted.length/2);return sorted.length%2?sorted[m]:(sorted[m-1]+sorted[m])/2;};
const validBars=(bars:ChartBar[])=>bars.length>=250&&bars.every((b,i)=>Number.isFinite(Date.parse(b.timestamp))&&[b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)&&b.open>0&&b.low>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&b.volume>=0&&(i===0||Date.parse(b.timestamp)>Date.parse(bars[i-1].timestamp)));
function summarize(strategy:BacktestStrategy,horizon:BacktestHorizon,trades:TradeWithBenchmark[],symbolBars:Map<string,number>,symbolsTested:number,confluenceBreakdown:ConfluenceMetric[],regimeBreakdown:WalkForwardMetric["regimeBreakdown"],portfolio:WalkForwardMetric["portfolio"]):Omit<WalkForwardMetric,"lastSignalAt"|"lastExitAt"|"opportunities"|"skippedGaps">{
 const returns=trades.map(t=>t.netReturnPct),wins=returns.filter(v=>v>0),losses=returns.filter(v=>v<0);
 const grossWin=wins.reduce((a,b)=>a+b,0),grossLoss=Math.abs(losses.reduce((a,b)=>a+b,0));

 const foldResults=Array.from({length:5},(_,fold)=>{const values=trades.filter(t=>t.fold===fold).map(t=>t.netReturnPct);return values.length?values.reduce((a,b)=>a+b,0)/values.length:null;});
 const bySymbol=[...symbolBars.entries()].map(([symbol,bars])=>{const own=trades.filter(t=>t.symbol===symbol),values=own.map(t=>t.netReturnPct);let compounded=1;for(const value of values)compounded*=1+value/100;return {symbol,bars,trades:own.length,winRatePct:values.length?values.filter(v=>v>0).length/values.length*100:null,averageReturnPct:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,totalReturnPct:values.length?(compounded-1)*100:null};});
 const active=bySymbol.filter(s=>s.trades>0),positive=active.filter(s=>(s.totalReturnPct??0)>0).length,positiveFolds=foldResults.filter(v=>v!==null&&v>0).length;
 const symbolReturns=active.map(s=>s.totalReturnPct??0);
 const worstSymbolDrawdown=Math.max(0,...active.map(s=>{let equity=1,peak=1,drawdown=0;for(const trade of trades.filter(t=>t.symbol===s.symbol)){equity*=1+trade.netReturnPct/100;peak=Math.max(peak,equity);drawdown=Math.max(drawdown,(peak-equity)/peak*100);}return drawdown;}));
 return {strategy,horizon,folds:5,trades:trades.length,symbolsWithTrades:active.length,symbolsTested,wins:wins.length,losses:losses.length,winRatePct:returns.length?wins.length/returns.length*100:null,averageReturnPct:returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:null,medianReturnPct:median(returns),expectancyPct:returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:null,profitFactor:grossLoss?grossWin/grossLoss:grossWin?null:null,totalReturnPct:symbolReturns.length?symbolReturns.reduce((a,b)=>a+b,0)/symbolReturns.length:null,maxDrawdownPct:trades.length?worstSymbolDrawdown:null,positiveFolds,positiveFoldPct:positiveFolds/5*100,positiveSymbols:positive,positiveSymbolPct:active.length?positive/active.length*100:null,matchedBuyHoldAveragePct:trades.length?trades.reduce((a,t)=>a+t.benchmarkReturnPct,0)/trades.length:null,coveragePct:symbolsTested?active.length/symbolsTested*100:0,lowSample:trades.length<100||active.length<10,symbolBreakdown:bySymbol,confluenceBreakdown,regimeBreakdown,portfolio};
}
export function runCrossStockWalkForward(histories:Record<string,ChartBar[]>,options:{source?:string;adjustment?:string;asOf?:string;costBpsPerSide?:number;horizons?:readonly BacktestHorizon[];marketProxy?:ChartBar[];portfolio?:PortfolioSettings}={}):CrossStockWalkForwardReport{
 const cost=options.costBpsPerSide??6,horizons=options.horizons??BACKTEST_HORIZONS;
 const dated=options.asOf!==undefined,cutoff=dated?completedSessionCutoff(options.asOf!):null;
 const day=(b:ChartBar)=>b.timestamp.slice(0,10);
 const completed=(bars:ChartBar[])=>dated?bars.filter(b=>cutoff&&day(b)<=cutoff&&isResearchSession(day(b))):bars.slice(0,-1);
 const entries=Object.entries(histories).map(([symbol,bars])=>[symbol.toUpperCase(),Array.isArray(bars)?completed(bars):[]] as const);
 const skipped:{symbol:string;reason:string}[]=[],valid=new Map<string,ChartBar[]>();
 for(const [symbol,bars] of entries){if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)){skipped.push({symbol,reason:"Invalid ticker"});continue;}if(!validBars(bars)||new Set(bars.map(day)).size!==bars.length){skipped.push({symbol,reason:"Fewer than 250 ordered, valid completed daily bars"});continue;}valid.set(symbol,bars);}
 // Choose the largest cohort with 250 observations in one dated span. Rejected series never define its endpoints.
 let cohort:string[]=[],startDay="",endDay="";
 const candidates=[...valid.entries()];
 for(const first of new Set(candidates.map(([,bars])=>day(bars[0])))){
  const ranges=candidates.map(([symbol,bars])=>({symbol,first:day(bars[0]),last:day(bars.at(-1)!),need:bars.findIndex(x=>day(x)>=first),bars}));
  for(const last of new Set(ranges.map(r=>r.last))){
   const group=ranges.filter(r=>r.first<=first&&r.last>=last&&r.need>=0&&r.bars[r.need+249]&&day(r.bars[r.need+249])<=last);
   if(!group.length)continue;
   const from=group.map(x=>x.first).sort().at(-1)!,to=group.map(x=>x.last).sort()[0];
   if(group.length>cohort.length||(group.length===cohort.length&&(to>endDay||to===endDay&&from<startDay))){
    cohort=group.map(x=>x.symbol);startDay=from;endDay=to;
   }
  }
 }
 for(const [symbol,bars] of candidates){
  if(cohort.includes(symbol))valid.set(symbol,bars.filter(b=>day(b)>=startDay&&day(b)<=endDay));
  else {valid.delete(symbol);skipped.push({symbol,reason:"Excluded from largest common 250-bar cohort"});}
 }
 const calendar=dated?researchSessions(startDay,endDay):[...new Set([...valid.values()].flatMap(bars=>bars.map(day)))].sort();
 const stamps=new Map([...valid.values()].flatMap(bars=>bars.map(b=>[day(b),b.timestamp] as const)));
 const commonStart=stamps.get(startDay)??null,commonEnd=stamps.get(endDay)??null;
 const folds=Array.from({length:5},(_,i)=>({start:Math.floor(calendar.length*(5+i)/10),end:Math.floor(calendar.length*(6+i)/10)}));
 const foldDates=folds.map(({start,end})=>({start:calendar[start],end:calendar[end-1]}));
 const empty=(message:string):CrossStockWalkForwardReport=>({returnPolicy:RETURN_POLICY,status:"insufficient-data",foldDates:[],source:"Alpaca IEX",timeframe:"1Day",barsPerSymbol:valid.size?Math.min(...[...valid.values()].map(b=>b.length)):0,symbolsRequested:entries.length,symbolsTested:valid.size,symbolsSkipped:skipped,firstBar:null,lastBar:null,folds:5,warmupPct:50,testFoldPct:10,costBpsPerSide:cost,metrics:[],message});
 if((dated&&!cutoff)||(options.source!==undefined&&options.source!=="Alpaca IEX")||(options.adjustment!==undefined&&options.adjustment!=="split"))return empty("Unverified feed, date or price adjustment.");
 if(!Number.isFinite(cost)||cost<0||cost>100)return empty("Execution friction must be between 0 and 100 basis points per side.");
 if(!horizons.length||horizons.some(h=>![5,15,30].includes(h)))return empty("Unsupported holding period.");
 if(valid.size<3)return empty("At least three symbols with 250 or more completed daily bars are required.");
 const analysesBySymbol=new Map<string,Map<number,ReturnType<typeof analyzeChart>>>();
 for(const [symbol,bars] of valid){const analyses=new Map<number,ReturnType<typeof analyzeChart>>();for(let i=40;i<bars.length-Math.min(...horizons);i++)analyses.set(i,analyzeChart(bars.slice(Math.max(0,i-259),i+1),true,false));analysesBySymbol.set(symbol,analyses);}
 const proxyRegimes=options.marketProxy?historicalProxyRegimes(completed(options.marketProxy),true):null;
 const firstTestSession=calendar[folds[0].start];
 const indices=new Map([...valid].map(([symbol,bars])=>[symbol,new Map(bars.map((b,i)=>[day(b),i]))]));
 const collected:WalkForwardMetric[]=[];
 for(const horizon of horizons)for(const strategy of strategies){
  let opportunities=0,skippedGaps=0,lastSignalAt:string|null=null,lastExitAt:string|null=null;
  const allTrades:TradeWithBenchmark[]=[],barsBySymbol=new Map<string,number>();
  const confluenceTrades:ConfluenceTrade[]=[];
  const portfolioSignals:PortfolioSignal[]=[];
  for(const [symbol,bars] of valid){
   barsBySymbol.set(symbol,bars.length);
   const index=indices.get(symbol)!,analyses=analysesBySymbol.get(symbol)!;
   let nextSignal=0;
   for(let fold=0;fold<5;fold++){
    const {start,end}=folds[fold];
    for(let slot=start;slot+horizon<end;slot++){
     const i=index.get(calendar[slot]);
     if(i===undefined||index.get(calendar[slot+horizon])!==i+horizon){skippedGaps++;continue;}
     opportunities++;
     if(!lastSignalAt||bars[i].timestamp>lastSignalAt){lastSignalAt=bars[i].timestamp;lastExitAt=bars[i+horizon].timestamp;}
     if(i<nextSignal&&!options.portfolio)continue;
     const analysis=analyses.get(i);if(!analysis)continue;
     const direction=directionForBacktest(strategy,analysis);if(!direction)continue;
     const entryBar=bars[i+1],exitBar=bars[i+horizon];
     if(options.portfolio&&direction==="long")portfolioSignals.push({symbol,entryAt:entryBar.timestamp,exitAt:exitBar.timestamp});
     if(i<nextSignal)continue;
     const fill=modelTrade(direction,entryBar.open,exitBar.close,cost);
     const matched=modelTrade("long",entryBar.open,exitBar.close,cost);
     if(!fill||!matched)continue;
     const {entry,exit,netReturnPct}=fill;
     const benchmarkReturnPct=matched.netReturnPct;
     const trade={symbol,fold,signalAt:analysis.asOf??bars[i].timestamp,entryAt:entryBar.timestamp,exitAt:exitBar.timestamp,direction,entryPrice:entry,exitPrice:exit,netReturnPct,benchmarkReturnPct};
     allTrades.push(trade);
     if(strategy==="Combined confluence")confluenceTrades.push(describeConfluenceTrade(trade,analysis));
     nextSignal=i+horizon;
    }
   }
  }
  const confluenceBreakdown=strategy==="Combined confluence"?summarizeConfluence(confluenceTrades):[];
  const regimeBreakdown=proxyRegimes?summarizeRegimes(allTrades,proxyRegimes):null;
  const portfolio=options.portfolio&&opportunities?simulateStrategyPortfolio(valid,portfolioSignals,firstTestSession,options.portfolio):null;
  collected.push({...summarize(strategy,horizon,allTrades,barsBySymbol,valid.size,confluenceBreakdown,regimeBreakdown,portfolio?.missingMarks.length?null:portfolio),lastSignalAt,lastExitAt,opportunities,skippedGaps});
 }
 return {returnPolicy:RETURN_POLICY,status:"ok",foldDates,source:"Alpaca IEX",timeframe:"1Day",barsPerSymbol:Math.min(...[...valid.values()].map(b=>b.length)),symbolsRequested:entries.length,symbolsTested:valid.size,symbolsSkipped:skipped,firstBar:commonStart,lastBar:commonEnd,folds:5,warmupPct:50,testFoldPct:10,costBpsPerSide:cost,metrics:collected,message:"Five shared chronological folds with rolling indicators. The first 50% of the calendar is used for indicator warm-up and the next five non-overlapping 10% blocks are tested. Strategy rules are fixed before all folds and no parameters are fit to test data. Signals use only completed bars through signal close, enter next daily open and exit at the close of the selected holding bar. Unconfirmed daily bars are excluded. Execution friction is applied adversely on both sides. This is not a delisted-stock survivorship-free universe and IEX is not consolidated SIP. Entries are modelled at the IEX bar open, not real fills. Results are computed in your browser and their input bars are not saved, so they cannot be checked later as point-in-time."};
}
