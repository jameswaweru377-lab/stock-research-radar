"use client";
import {useMemo,useState} from "react";
import type {ChartBar} from "@/lib/market/chart-intervals";
import {analyzeChart} from "@/lib/market/chart-analysis";
const patternKinds:readonly string[]=["Morning Star","Evening Star","Bullish Engulfing","Bearish Engulfing","Hammer","Shooting Star","Doji"];
const features=["Candlestick patterns","Market structure","Liquidity sweeps","Fair Value Gaps","Order Blocks","EMA trend","RSI","Relative volume"] as const;
type Feature=typeof features[number];
export function ChartAnalysisPanel({symbol,bars,interval}:{symbol:string;bars:ChartBar[];interval:string}){
 const [enabled,setEnabled]=useState<Feature[]>([...features]);
 const analysis=useMemo(()=>analyzeChart(bars,!interval.endsWith("T")),[bars,interval]);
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
 return <section className="panel p-4 sm:p-5" aria-label={symbol+" technical analysis"}>
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><p className="eyebrow">Chart intelligence</p><h2 className="text-lg font-semibold">{symbol} technical analysis</h2><p className="muted text-xs">Closed-candle analysis. Directional classifications are research hypotheses, not order instructions or guaranteed outcomes.</p></div>
   <div className="rounded-lg border px-3 py-2 text-right" style={{borderColor:"var(--line)"}}><strong className="text-sm" style={{color:signalTone}}>{analysis.label}</strong><p className="muted text-xs">{analysis.confidence} evidence · {analysis.score===null?"No score":(analysis.score>0?"+":"")+analysis.score}</p></div>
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
 </section>;
}
