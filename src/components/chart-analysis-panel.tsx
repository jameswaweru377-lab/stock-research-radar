"use client";
import {ChartLabel} from "./copilot/glossary";
import {useMemo,useState} from "react";
import type {ChartBar} from "../lib/market/chart-intervals";
import {analyzeChart} from "../lib/market/chart-analysis";
import {runChartBacktest,type BacktestHorizon} from "../lib/market/chart-backtest";
const patternKinds:readonly string[]=["Morning Star","Evening Star","Bullish Engulfing","Bearish Engulfing","Hammer","Shooting Star","Doji"];
export const chartAnalysisFeatures=["Candlestick patterns","Market structure","Liquidity sweeps","Fair Value Gaps","Order Blocks","EMA trend","RSI","Relative volume"] as const;
export type ChartAnalysisFeature=typeof chartAnalysisFeatures[number];
export const defaultChartAnalysisFeatures:ChartAnalysisFeature[]=["EMA trend","RSI","Relative volume"];
export const patternDrawingNote="Drawing only. Tested on our data: no better than random.";

export function ChartAnalysisControls({enabledFeatures,onToggle}:{enabledFeatures:ChartAnalysisFeature[];onToggle:(feature:ChartAnalysisFeature)=>void}){
 return <div className="radar-chart-feature-toolbar" role="group" aria-label="Technical analysis overlays">
  <details><summary>Pattern drawings</summary>
  {chartAnalysisFeatures.filter(feature=>!defaultChartAnalysisFeatures.includes(feature)).map(feature=><button key={feature} type="button" className="radar-chart-feature-toggle"
    aria-pressed={enabledFeatures.includes(feature)} onClick={()=>onToggle(feature)}>{feature}<small>{["Candlestick patterns","Liquidity sweeps","Fair Value Gaps"].includes(feature)?patternDrawingNote:"Drawing only. Not tested yet."}</small></button>)}</details><details><summary>Indicators</summary><p>Describes the past, not the future.</p>{defaultChartAnalysisFeatures.map(feature=><button key={feature} type="button" className="radar-chart-feature-toggle" aria-pressed={enabledFeatures.includes(feature)} onClick={()=>onToggle(feature)}>{feature}</button>)}</details>
 </div>;
}

export function ChartAnalysisPanel({symbol,bars,historyBars,interval,feedFresh=true,enabledFeatures}:{symbol:string;bars:ChartBar[];historyBars?:ChartBar[];interval:string;feedFresh?:boolean;enabledFeatures:ChartAnalysisFeature[]}){

 const analysis=useMemo(()=>analyzeChart(bars,!interval.endsWith("T")),[bars,interval]);
 const [horizon,setHorizon]=useState<BacktestHorizon>(5);
 const timeBased=/^[0-9]+[mhd]$/.test(interval);
 const backtest=useMemo(()=>timeBased?runChartBacktest(historyBars??bars):{status:"insufficient-data" as const,bars:0,firstBar:null,lastBar:null,outOfSampleStartsAt:null,costBpsPerSide:6,metrics:[],message:"Time-based bars are required for this initial validation."},[historyBars,bars,timeBased]);
 const oos=backtest.metrics.filter(metric=>metric.period==="out-of-sample"&&metric.horizon===horizon);
 const full=backtest.metrics.filter(metric=>metric.period==="full-history"&&metric.horizon===horizon);
 const pct=(value:number|null)=>value===null?"N/A":(value>=0?"+":"")+value.toFixed(2)+"%";
 const shown=analysis.events.filter(event=>{
  if(patternKinds.includes(event.kind))return enabledFeatures.includes("Candlestick patterns");
  if(event.kind==="BOS"||event.kind==="CHoCH")return enabledFeatures.includes("Market structure");
  if(event.kind==="Liquidity sweep")return enabledFeatures.includes("Liquidity sweeps");
  if(event.kind.includes("FVG"))return enabledFeatures.includes("Fair Value Gaps");
  if(event.kind.includes("order block"))return enabledFeatures.includes("Order Blocks");
  return true;
 });
 const value=(n:number|null)=>n===null?"Needs more data":n.toFixed(2);
 return <section className="panel p-4 sm:p-5 radar-chart-analysis-details" aria-label={symbol+" technical analysis"}>
  <details className="mt-4"><summary>Chart analysis and validation</summary>
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><p className="eyebrow">Chart intelligence</p><h2 className="text-lg font-semibold">{symbol} technical analysis</h2><p className="muted text-xs">Closed-candle analysis. Directional classifications are research hypotheses, not order instructions or guaranteed outcomes.</p></div>

  </div>
  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
   {enabledFeatures.includes("EMA trend")&&<div className="rounded-lg p-3" style={{background:"var(--surface)"}}><p className="muted text-xs"><ChartLabel label="EMA 9"/></p><strong>{value(analysis.indicators.ema9)}</strong></div>}
   {enabledFeatures.includes("EMA trend")&&<div className="rounded-lg p-3" style={{background:"var(--surface)"}}><p className="muted text-xs"><ChartLabel label="EMA 20"/></p><strong>{value(analysis.indicators.ema20)}</strong></div>}
   {enabledFeatures.includes("RSI")&&<div className="rounded-lg p-3" style={{background:"var(--surface)"}}><p className="muted text-xs"><ChartLabel label="RSI 14"/></p><strong>{value(analysis.indicators.rsi14)}</strong></div>}
   {enabledFeatures.includes("Relative volume")&&<div className="rounded-lg p-3" style={{background:"var(--surface)"}}><p className="muted text-xs"><ChartLabel label="Relative volume"/></p><strong>{analysis.indicators.relativeVolume===null?(interval.endsWith("T")?"Unavailable on tick bars":"Needs data"):analysis.indicators.relativeVolume.toFixed(2)+"x"}</strong></div>}
  </div>
  <details className="mt-4"><summary>Pattern drawings</summary><p>{patternDrawingNote}</p><div className="grid gap-4 md:grid-cols-2">
   <div><h3 className="mb-2 text-sm font-semibold">Detected structure</h3>{shown.length?<ul className="space-y-2">{shown.map((event,i)=><li key={event.kind+event.index+i} className="rounded-lg p-3 text-sm" style={{background:"var(--surface)"}}><div className="flex justify-between gap-2"><strong><ChartLabel label={event.kind}/></strong><span style={{color:event.direction==="bullish"?"#16a36a":event.direction==="bearish"?"#dc5360":"var(--sub)"}}>{event.direction}</span></div><p className="muted mt-1 text-xs">{event.detail}</p><p className="mt-1 text-xs">Reference level: {value(event.level)}</p></li>)}</ul>:<p className="muted text-sm">No active structures in the selected observations.</p>}</div>
   <div><h3 className="mb-2 text-sm font-semibold">Drawing context</h3><p className="muted mt-3 text-xs">{!feedFresh?"Data blocked for live observations. ":""}Interval: {interval}. Uses {Math.max(0,bars.length-1)} completed observations. Latest bar is excluded while it may still be forming.</p><p className="muted mt-1 text-xs">A setup is not an order instruction. Validate liquidity, spread, event risk and your own risk limits before acting.</p></div>
  </div></details>
  <div className="mt-6 border-t pt-5" style={{borderColor:"var(--line)"}}>
   <div className="flex flex-wrap items-start justify-between gap-3">
    <div><p className="eyebrow">Historical validation</p><h3 className="text-base font-semibold">Does this strategy hold up?</h3><p className="muted text-xs">Chronological replay. The final 30% is held out and not used to choose thresholds.</p></div>
    <label className="radar-chart-select"><span className="mr-2 text-xs">Holding period</span><select aria-label="Backtest holding period" value={horizon} onChange={event=>setHorizon(Number(event.target.value) as BacktestHorizon)}><option value={5}>5 bars</option><option value={15}>15 bars</option><option value={30}>30 bars</option></select></label>
   </div>
   {!timeBased?<p className="muted mt-3 text-sm">Switch to a minute, hour or daily interval to run validation. Tick and second bars are excluded from this first test because trade-print sampling can distort comparisons.</p>:backtest.status!=="ok"?<p className="muted mt-3 text-sm">{backtest.message} Select a longer history, ideally 1,000 bars, from the chart History control.</p>:<>
    <p className="muted mt-3 text-xs">{backtest.bars} completed historical bars · {backtest.firstBar?new Date(backtest.firstBar).toLocaleString():""} to {backtest.lastBar?new Date(backtest.lastBar).toLocaleString():""} · Out-of-sample starts {backtest.outOfSampleStartsAt?new Date(backtest.outOfSampleStartsAt).toLocaleString():"N/A"} · Assumed execution friction {backtest.costBpsPerSide} bps per side.</p>
    <h4 className="mt-4 mb-2 text-sm font-semibold">Out-of-sample results</h4><p className="muted text-xs">Returns v2 use entry capital. Older short results used cover prices and require original inputs to verify. Matched long uses the same symbol and dates.</p>
    <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs">
     <thead><tr className="muted border-b" style={{borderColor:"var(--line)"}}><th className="py-2 pr-3">Strategy</th><th className="py-2 pr-3">Trades</th><th className="py-2 pr-3">Win rate</th><th className="py-2 pr-3">Expectancy / trade</th><th className="py-2 pr-3">Profit factor</th><th className="py-2 pr-3">Max drawdown</th><th className="py-2 pr-3">Coverage</th><th className="py-2">Matched long</th></tr></thead>
     <tbody>{oos.map(metric=><tr key={metric.strategy} className="border-b" style={{borderColor:"var(--line)"}}><td className="py-2 pr-3 font-medium">{metric.strategy}</td><td className="py-2 pr-3 tabular-nums">{metric.trades} ({metric.longTrades}L/{metric.shortTrades}S){metric.trades>0&&metric.trades<30?" · low sample":""}</td><td className="py-2 pr-3 tabular-nums">{metric.winRatePct===null?"N/A":metric.winRatePct.toFixed(1)+"%"}</td><td className="py-2 pr-3 tabular-nums">{pct(metric.averageReturnPct)}</td><td className="py-2 pr-3 tabular-nums">{metric.profitFactor===null?"N/A":metric.profitFactor.toFixed(2)}</td><td className="py-2 pr-3 tabular-nums">{pct(metric.maxDrawdownPct)}</td><td className="py-2 pr-3 tabular-nums">{metric.coveragePct.toFixed(1)}%</td><td className="py-2 tabular-nums">{pct(metric.matchedBuyHoldAveragePct)}</td></tr>)}</tbody>
    </table></div>
    {!oos.some(metric=>metric.trades>0)&&<p className="muted mt-2 text-xs">No out-of-sample trades for this holding period. This means the held-out segment is too short or the rules produced no qualifying signals. It does not mean a 0% win rate.</p>}
    <h4 className="mt-5 mb-2 text-sm font-semibold">Full-history context</h4>
    <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-xs"><thead><tr className="muted border-b" style={{borderColor:"var(--line)"}}><th className="py-2 pr-3">Strategy</th><th className="py-2 pr-3">Trades</th><th className="py-2 pr-3">Win rate</th><th className="py-2 pr-3">Avg net / trade</th><th className="py-2">Total compounded return</th></tr></thead><tbody>{full.map(metric=><tr key={metric.strategy} className="border-b" style={{borderColor:"var(--line)"}}><td className="py-2 pr-3 font-medium">{metric.strategy}</td><td className="py-2 pr-3">{metric.trades} ({metric.longTrades}L/{metric.shortTrades}S)</td><td className="py-2 pr-3">{metric.winRatePct===null?"N/A":metric.winRatePct.toFixed(1)+"%"}</td><td className="py-2 pr-3">{pct(metric.averageReturnPct)}</td><td className="py-2">{pct(metric.totalReturnPct)}</td></tr>)}</tbody></table></div>
    <p className="muted mt-3 text-xs">Treat results with fewer than 30 out-of-sample trades as preliminary. Data is the selected symbol’s available Alpaca IEX history, not consolidated US tape. Returns apply adverse execution friction on entry and exit. The benchmark is buy-and-hold over the same entry and exit windows. The test does not model stop-losses, market impact, halts, borrow availability or short-sale costs. Win rate is not a probability forecast.</p>
   </>}
  </div>
  </details>
 </section>;
}