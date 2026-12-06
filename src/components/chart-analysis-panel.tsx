"use client";
import {useMemo,useState} from "react";
import type {ChartBar} from "../lib/market/chart-intervals";
import type {assessTechnicalSignal} from "../lib/market/technical-signals";
import {analyzeChart} from "../lib/market/chart-analysis";
import {runChartBacktest,type BacktestHorizon} from "../lib/market/chart-backtest";
const patternKinds:readonly string[]=["Morning Star","Evening Star","Bullish Engulfing","Bearish Engulfing","Hammer","Shooting Star","Doji"];
const features=["Candlestick patterns","Market structure","Liquidity sweeps","Fair Value Gaps","Order Blocks","EMA trend","RSI","Relative volume"] as const;
type Feature=typeof features[number];
export function ChartAnalysisPanel({symbol,bars,historyBars,interval,feedFresh=true,technicalSignal}:{symbol:string;bars:ChartBar[];historyBars?:ChartBar[];interval:string;feedFresh?:boolean;technicalSignal?:ReturnType<typeof assessTechnicalSignal>}){
 const [enabled,setEnabled]=useState<Feature[]>([...features]);
 const analysis=useMemo(()=>analyzeChart(bars,!interval.endsWith("T")),[bars,interval]);
 const [horizon,setHorizon]=useState<BacktestHorizon>(5);
 const timeBased=/^[0-9]+[mhd]$/.test(interval);
 const backtest=useMemo(()=>timeBased?runChartBacktest(historyBars??bars):{status:"insufficient-data" as const,bars:0,firstBar:null,lastBar:null,outOfSampleStartsAt:null,costBpsPerSide:6,metrics:[],message:"Time-based bars are required for this initial validation."},[historyBars,bars,timeBased]);
 const oos=backtest.metrics.filter(metric=>metric.period==="out-of-sample"&&metric.horizon===horizon);
 const full=backtest.metrics.filter(metric=>metric.period==="full-history"&&metric.horizon===horizon);
 const pct=(value:number|null)=>value===null?"N/A":(value>=0?"+":"")+value.toFixed(2)+"%";
 const shown=analysis.events.filter(event=>{
  if(patternKinds.includes(event.kind))return enabled.includes("Candlestick patterns");
  if(event.kind==="BOS"||event.kind==="CHoCH")return enabled.includes("Market structure");
  if(event.kind==="Liquidity sweep")return enabled.includes("Liquidity sweeps");
  if(event.kind.includes("FVG"))return enabled.includes("Fair Value Gaps");
  if(event.kind.includes("order block"))return enabled.includes("Order Blocks");
  return true;
 });
 const value=(n:number|null)=>n===null?"Needs more data":n.toFixed(2);
 const toggle=(feature:Feature)=>setEnabled(old=>old.includes(feature)?old.filter(x=>x!==feature):[...old,feature]);
 const signalTone=analysis.bias==="bullish"?"#16a36a":analysis.bias==="bearish"?"#dc5360":"var(--sub)";
 const plan=analysis.tradePlan;
 const planTone=plan.action==="BUY"?"#16a36a":plan.action==="SELL"?"#dc5360":"var(--sub)";
 const planLabel=!feedFresh?"WAIT · FEED NOT LIVE":plan.stage==="confirmed"?plan.action+" · CONFIRMED":plan.stage==="watch"?plan.action+" · WATCH":"WAIT · NO CONFIRMED SETUP";
 const planPrice=(n:number|null)=>n===null?"Not available":n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:6});
 return <section className="panel p-4 sm:p-5" aria-label={symbol+" technical analysis"}>
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><p className="eyebrow">Chart intelligence</p><h2 className="text-lg font-semibold">{symbol} technical analysis</h2><p className="muted text-xs">Closed-candle analysis. Directional classifications are research hypotheses, not order instructions or guaranteed outcomes.</p></div>
   <div className="rounded-lg border px-3 py-2 text-right" style={{borderColor:"var(--line)"}}><strong className="text-sm" style={{color:signalTone}}>{analysis.bias.toUpperCase()} BIAS</strong><p className="muted text-xs">Directional evidence score · {analysis.score===null?"No score":(analysis.score>0?"+":"")+analysis.score}. Not a trade instruction.</p></div>
  </div>
  {technicalSignal&&<div className="mt-4 rounded-xl border p-4" style={{borderColor:"var(--line)"}}>
   <p className="eyebrow">Experimental technical evidence · {technicalSignal.version}</p>
   <h3 className="font-semibold">{technicalSignal.direction?.toUpperCase()??"NEUTRAL"} · {technicalSignal.stage.toUpperCase()}</h3>
   <p className="muted text-xs">Research snapshot only. A confirmed snapshot is not an episode entry. Historical markers require two consecutive qualifying observations. Evidence scores are not win probabilities.</p>
   <p className="mt-2 text-sm">Bullish {technicalSignal.bullishScore}/100 · Bearish {technicalSignal.bearishScore}/100</p>
   <p className="muted text-xs">5m {technicalSignal.timeframes.fiveMinute} · 15m {technicalSignal.timeframes.fifteenMinute} · 1h {technicalSignal.timeframes.hourly} · Daily {technicalSignal.timeframes.daily} (advisory)</p>
   <ul className="mt-2 list-disc pl-5 text-xs">{technicalSignal.evidence.map(e=><li key={e.reason}>{e.reason} (+{e.points})</li>)}</ul>
   {!technicalSignal.gates.passed&&<ul className="mt-2 list-disc pl-5 text-xs text-amber-600">{technicalSignal.gates.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul>}
   {technicalSignal.action&&<p className="mt-2 text-xs">Hypothetical position interpretation: {technicalSignal.direction==="bullish"?"Flat: BUY setup · Short: COVER risk · Long: continuation evidence":"Flat: SHORT setup · Long: SELL risk · Short: continuation evidence"}. Not a position-specific instruction or order.</p>}
   {technicalSignal.downsideRisk.length>0&&<p className="mt-2 text-xs">Downside evidence: {technicalSignal.downsideRisk.join(" · ")}</p>}
  </div>}
  <div className="mt-4 rounded-xl border p-4" style={{borderColor:"var(--line)",background:"var(--surface)"}} aria-label="Evidence-gated trade plan">
   <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="eyebrow">Evidence-gated decision</p><h3 className="text-base font-semibold">Buy / sell assessment</h3></div><strong className="text-sm" style={{color:feedFresh?planTone:"var(--sub)"}}>{planLabel}</strong></div>
   <p className="muted mt-1 text-xs">{!feedFresh?"The market feed is not confirmed live. Historical candle analysis remains visible, but actionable status is suppressed.":plan.stage==="confirmed"?"All four confirmation groups are present on the latest completed candle. This is still a research setup, not an order.":plan.stage==="watch"?"Three of four confirmation groups are present. Wait for the missing confirmation before considering an entry.":"The system has not found enough independent confirmation. A single candle pattern never triggers a trade plan."}</p>
   <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
    <div><p className="muted text-xs">Entry reference</p><strong className="tabular-nums">{planPrice(plan.entryReference)}</strong></div>
    <div><p className="muted text-xs">Invalidation / stop reference</p><strong className="tabular-nums">{planPrice(plan.invalidation)}</strong></div>
    <div><p className="muted text-xs">Target 1</p><strong className="tabular-nums">{planPrice(plan.target1)}</strong></div>
    <div><p className="muted text-xs">Target 2</p><strong className="tabular-nums">{planPrice(plan.target2)}</strong></div>
   </div>
   <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs"><span>{plan.confirmations}/4 confirmation groups</span><span>Risk/reward target: {plan.riskReward===null?"Not set":"1:"+plan.riskReward.toFixed(1)}</span><span>Strength: {feedFresh?plan.confidence:"suppressed"}</span></div>
   <ul className="mt-3 grid gap-1 text-xs sm:grid-cols-2">{plan.reasons.map((reason,i)=><li key={i} className="muted">• {reason}</li>)}</ul>
   <p className="muted mt-3 text-xs">Levels are calculated from the latest completed candle and ATR. Entry reference is not a guaranteed fill. Targets and invalidation do not model gaps, slippage beyond the backtest assumption, halts or spread. No orders are placed.</p>
  </div>
  <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Analysis overlays">
   {features.map(feature=><button key={feature} type="button" aria-pressed={enabled.includes(feature)} onClick={()=>toggle(feature)} className={enabled.includes(feature)?"action":"control"}>{feature}</button>)}
  </div>
  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
   {enabled.includes("EMA trend")&&<div className="rounded-lg p-3" style={{background:"var(--surface)"}}><p className="muted text-xs">EMA 9</p><strong>{value(analysis.indicators.ema9)}</strong></div>}
   {enabled.includes("EMA trend")&&<div className="rounded-lg p-3" style={{background:"var(--surface)"}}><p className="muted text-xs">EMA 20</p><strong>{value(analysis.indicators.ema20)}</strong></div>}
   {enabled.includes("RSI")&&<div className="rounded-lg p-3" style={{background:"var(--surface)"}}><p className="muted text-xs">RSI 14</p><strong>{value(analysis.indicators.rsi14)}</strong></div>}
   {enabled.includes("Relative volume")&&<div className="rounded-lg p-3" style={{background:"var(--surface)"}}><p className="muted text-xs">Relative volume</p><strong>{analysis.indicators.relativeVolume===null?(interval.endsWith("T")?"Unavailable on tick bars":"Needs data"):analysis.indicators.relativeVolume.toFixed(2)+"x"}</strong></div>}
  </div>
  <div className="mt-4 grid gap-4 md:grid-cols-2">
   <div><h3 className="mb-2 text-sm font-semibold">Detected structure</h3>{shown.length?<ul className="space-y-2">{shown.map((event,i)=><li key={event.kind+event.index+i} className="rounded-lg p-3 text-sm" style={{background:"var(--surface)"}}><div className="flex justify-between gap-2"><strong>{event.kind}</strong><span style={{color:event.direction==="bullish"?"#16a36a":event.direction==="bearish"?"#dc5360":"var(--sub)"}}>{event.direction}</span></div><p className="muted mt-1 text-xs">{event.detail}</p><p className="mt-1 text-xs">Reference level: {value(event.level)}</p></li>)}</ul>:<p className="muted text-sm">No active structures in the selected observations.</p>}</div>
   <div><h3 className="mb-2 text-sm font-semibold">Why this signal?</h3><ul className="list-disc space-y-2 pl-5 text-sm">{analysis.reasons.map((reason,i)=><li key={i}>{reason}</li>)}</ul><p className="muted mt-3 text-xs">Interval: {interval}. Uses {Math.max(0,bars.length-1)} completed observations. Latest bar is excluded while it may still be forming.</p><p className="muted mt-1 text-xs">A setup is not an order instruction. Validate liquidity, spread, event risk and your own risk limits before acting.</p></div>
  </div>
  <div className="mt-6 border-t pt-5" style={{borderColor:"var(--line)"}}>
   <div className="flex flex-wrap items-start justify-between gap-3">
    <div><p className="eyebrow">Historical validation</p><h3 className="text-base font-semibold">Does this strategy hold up?</h3><p className="muted text-xs">Chronological replay. The final 30% is held out and not used to choose thresholds.</p></div>
    <label className="radar-chart-select"><span className="mr-2 text-xs">Holding period</span><select aria-label="Backtest holding period" value={horizon} onChange={event=>setHorizon(Number(event.target.value) as BacktestHorizon)}><option value={5}>5 bars</option><option value={15}>15 bars</option><option value={30}>30 bars</option></select></label>
   </div>
   {!timeBased?<p className="muted mt-3 text-sm">Switch to a minute, hour or daily interval to run validation. Tick and second bars are excluded from this first test because trade-print sampling can distort comparisons.</p>:backtest.status!=="ok"?<p className="muted mt-3 text-sm">{backtest.message} Select a longer history, ideally 1,000 bars, from the chart History control.</p>:<>
    <p className="muted mt-3 text-xs">{backtest.bars} completed historical bars · {backtest.firstBar?new Date(backtest.firstBar).toLocaleString():""} to {backtest.lastBar?new Date(backtest.lastBar).toLocaleString():""} · Out-of-sample starts {backtest.outOfSampleStartsAt?new Date(backtest.outOfSampleStartsAt).toLocaleString():"N/A"} · Assumed execution friction {backtest.costBpsPerSide} bps per side.</p>
    <h4 className="mt-4 mb-2 text-sm font-semibold">Out-of-sample results</h4>
    <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs">
     <thead><tr className="muted border-b" style={{borderColor:"var(--line)"}}><th className="py-2 pr-3">Strategy</th><th className="py-2 pr-3">Trades</th><th className="py-2 pr-3">Win rate</th><th className="py-2 pr-3">Expectancy / trade</th><th className="py-2 pr-3">Profit factor</th><th className="py-2 pr-3">Max drawdown</th><th className="py-2 pr-3">Coverage</th><th className="py-2">Matched buy & hold</th></tr></thead>
     <tbody>{oos.map(metric=><tr key={metric.strategy} className="border-b" style={{borderColor:"var(--line)"}}><td className="py-2 pr-3 font-medium">{metric.strategy}</td><td className="py-2 pr-3 tabular-nums">{metric.trades} ({metric.longTrades}L/{metric.shortTrades}S){metric.trades>0&&metric.trades<30?" · low sample":""}</td><td className="py-2 pr-3 tabular-nums">{metric.winRatePct===null?"N/A":metric.winRatePct.toFixed(1)+"%"}</td><td className="py-2 pr-3 tabular-nums">{pct(metric.averageReturnPct)}</td><td className="py-2 pr-3 tabular-nums">{metric.profitFactor===null?"N/A":metric.profitFactor.toFixed(2)}</td><td className="py-2 pr-3 tabular-nums">{pct(metric.maxDrawdownPct)}</td><td className="py-2 pr-3 tabular-nums">{metric.coveragePct.toFixed(1)}%</td><td className="py-2 tabular-nums">{pct(metric.matchedBuyHoldAveragePct)}</td></tr>)}</tbody>
    </table></div>
    {!oos.some(metric=>metric.trades>0)&&<p className="muted mt-2 text-xs">No out-of-sample trades for this holding period. This means the held-out segment is too short or the rules produced no qualifying signals. It does not mean a 0% win rate.</p>}
    <h4 className="mt-5 mb-2 text-sm font-semibold">Full-history context</h4>
    <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-xs"><thead><tr className="muted border-b" style={{borderColor:"var(--line)"}}><th className="py-2 pr-3">Strategy</th><th className="py-2 pr-3">Trades</th><th className="py-2 pr-3">Win rate</th><th className="py-2 pr-3">Avg net / trade</th><th className="py-2">Total compounded return</th></tr></thead><tbody>{full.map(metric=><tr key={metric.strategy} className="border-b" style={{borderColor:"var(--line)"}}><td className="py-2 pr-3 font-medium">{metric.strategy}</td><td className="py-2 pr-3">{metric.trades} ({metric.longTrades}L/{metric.shortTrades}S)</td><td className="py-2 pr-3">{metric.winRatePct===null?"N/A":metric.winRatePct.toFixed(1)+"%"}</td><td className="py-2 pr-3">{pct(metric.averageReturnPct)}</td><td className="py-2">{pct(metric.totalReturnPct)}</td></tr>)}</tbody></table></div>
    <p className="muted mt-3 text-xs">Treat results with fewer than 30 out-of-sample trades as preliminary. Data is the selected symbol’s available Alpaca IEX history, not consolidated US tape. Returns apply adverse execution friction on entry and exit. The benchmark is buy-and-hold over the same entry and exit windows. The test does not model stop-losses, market impact, halts, borrow availability or short-sale costs. Win rate is not a probability forecast.</p>
   </>}
  </div>
 </section>;
}