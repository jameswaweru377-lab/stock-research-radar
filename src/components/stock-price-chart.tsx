"use client";
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import type { ClosePoint } from "@/lib/studio/types";
import type { TechnicalBar } from "@/lib/studio/technical";
import { MultiYearReturns } from "./multi-year-returns";
import { chartPeriods, chartReturn, chartSeries, selectChartPeriod, type StockChartPeriod } from "../lib/studio/stock-chart";
import { usd, percent } from "../lib/data/format";
import type { StockPerformanceReading } from "./stock-performance";
import styles from "./stock-detail.module.css";
import type { SplitEvent } from "../lib/market/split-history";
import { useSplitHistory } from "./use-split-history";
import { ReverseSplitBadge, SplitAdjustedNote } from "./split-notes";

const shortDate = new Intl.DateTimeFormat("en-GB",{month:"short",day:"numeric",timeZone:"UTC"});
const fullDate = new Intl.DateTimeFormat("en-GB",{year:"numeric",month:"short",day:"numeric",timeZone:"UTC"});
const monthDate = new Intl.DateTimeFormat("en-GB",{month:"short",timeZone:"UTC"});
const volumeFormat=new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:1});
const signed=(value:number|null)=>value===null?"Unavailable":(value>0?"+":"")+percent(value);
const direction=(value:number|null)=>value===null?undefined:value>0?"up":value<0?"down":undefined;

export function ChartObservation({points,candles,mode,expanded,symbol,period,splits=[]}:{
  points:ClosePoint[];candles:TechnicalBar[];mode:"line"|"candles";expanded:boolean;symbol:string;period:StockChartPeriod;splits?:SplitEvent[];
}){
  const frame=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(1200);
  const [cursor,setCursor]=useState<number|null>(null);
  const gradient=useId();
  const chartTone = !points.length ? "flat" : points.at(-1)!.close > points[0].close ? "up" : points.at(-1)!.close < points[0].close ? "down" : "flat";
  useEffect(()=>{
    if(!frame.current)return;
    const el=frame.current;
    const resize=()=>setWidth(Math.max(280,Math.round(el.clientWidth)));
    resize();
    const observer=new ResizeObserver(resize);observer.observe(el);return()=>observer.disconnect();
  },[]);
  const data=mode==="candles"?candles:points;
  const H=expanded?Math.max(370,Math.min(620,width*.51)):Math.max(235,Math.min(335,width*.27));
  const left=width<480?52:66, right=width-14, top=18, bottom=H-26;
  const withVolume=candles.length>0&&candles.length===data.length;
  const volumeHeight=withVolume?Math.max(24,H*.095):0;
  const priceBottom=bottom-volumeHeight;
  const prices=mode==="candles"?candles.flatMap(p=>[p.low,p.high]):points.map(p=>p.close);
  const lo=Math.min(...prices),hi=Math.max(...prices);
  const pad=Math.max((hi-lo)*.08,lo*.012);
  const min=Math.max(0,lo-pad),max=hi+pad;
  const start=Date.parse(data[0]?.date??""),end=Date.parse(data.at(-1)?.date??"");
  const x=(date:string)=>left+(Date.parse(date)-start)/Math.max(1,end-start)*(right-left);
  const y=(value:number)=>priceBottom-(value-min)/Math.max(.00001,max-min)*(priceBottom-top);
  const poly=points.map(p=>x(p.date).toFixed(2)+","+y(p.close).toFixed(2)).join(" ");
  const candleWidth=Math.max(1.2,Math.min(13,(right-left)/Math.max(1,data.length)*.68));
  const maxVolume=Math.max(0,...candles.map(b=>b.volume));
  const active=cursor==null?null:data[Math.min(cursor,data.length-1)];
  const activeBar=active?candles.find(bar=>bar.date===active.date):null;
  const firstDate=data[0]?.date??"",lastDate=data.at(-1)?.date??"";
  const splitMarks=splits.filter(s=>s.date>=firstDate&&s.date<=lastDate);
  const activeSplit=active?splitMarks.find(s=>s.date===active.date):undefined;
  const ticks=width<500?4:Math.min(12,Math.max(4,Math.floor(width/108)));
  const axisDecimals=hi<10?2:hi<100?1:0;
  const priceAxis=(value:number)=>"$"+value.toLocaleString("en-US",{maximumFractionDigits:axisDecimals});
  const inspectPointer=(event:PointerEvent<SVGSVGElement>)=>{
    const rect=event.currentTarget.getBoundingClientRect();
    const offset=(event.clientX-rect.left)/Math.max(1,rect.width)*width;
    let nearest=0;
    for(let i=1;i<data.length;i++)if(Math.abs(x(data[i].date)-offset)<Math.abs(x(data[nearest].date)-offset))nearest=i;
    setCursor(nearest);
  };
  return <div className={styles.chartFrame} data-direction={chartTone} ref={frame}>
    {data.length<2 ? <div className={styles.emptyChart} role="status">Not enough verified completed sessions to draw this period.</div> : <>
      <div className={styles.chartReadout} aria-live="polite">
        {active?<><strong>{fullDate.format(new Date(active.date))}</strong> <span>Close {usd(active.close)}</span>{activeBar&&<><span>O {usd(activeBar.open)}</span><span>H {usd(activeBar.high)}</span><span>L {usd(activeBar.low)}</span><span>Volume {volumeFormat.format(activeBar.volume)}</span></>}{activeSplit&&<span data-split={activeSplit.kind}>{activeSplit.label}</span>}</>:<span>USD · {mode==="candles"?"Daily open, high, low and close":"Completed daily close"}{withVolume?" · IEX volume":""}</span>}
      </div>
      <svg viewBox={`0 0 ${width} ${H}`} className={styles.svg} tabIndex={0} role="img"
        aria-label={`${symbol} ${period.toUpperCase()} split-adjusted IEX daily ${mode==="candles"?"candlestick":"close"} chart, ${data[0].date} to ${data.at(-1)!.date}. Tap or hover to inspect observations, or use left and right arrow keys.`}
        onPointerMove={inspectPointer} onPointerDown={inspectPointer} onPointerLeave={event=>{if(event.pointerType==="mouse")setCursor(null);}} onBlur={()=>setCursor(null)}
        onKeyDown={event=>{if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();setCursor(current=>Math.max(0,Math.min(data.length-1,(current??data.length-1)+(event.key==="ArrowLeft"?-1:1))));}else if(event.key==="Escape")setCursor(null);}}>
        <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--price-chart-color)" stopOpacity=".26"/><stop offset="100%" stopColor="var(--price-chart-color)" stopOpacity=".035"/></linearGradient></defs>
        {[0,1,2,3,4].map(i=>{const yy=top+(priceBottom-top)*i/4;return <g key={i}><line className={styles.gridline} x1={left} x2={right} y1={yy} y2={yy}/><text className={styles.axis} textAnchor="end" x={left-8} y={yy+4}>{priceAxis(max-(max-min)*i/4)}</text></g>;})}
        {Array.from({length:Math.min(ticks,data.length)},(_,i)=>data[Math.round((data.length-1)*i/(Math.min(ticks,data.length)-1))]).map((p,i,arr)=>{const xx=x(p.date);return <g key={p.date}><line className={styles.gridline} x1={xx} x2={xx} y1={top} y2={bottom}/><text className={styles.axis} x={xx} y={H-8} textAnchor={i===0?"start":i===arr.length-1?"end":"middle"}>{period==="1d"||period==="1w"||period==="1m"?shortDate.format(new Date(p.date)):monthDate.format(new Date(p.date))}</text></g>;})}
        {mode==="line"&&<><polygon points={`${left},${priceBottom} ${poly} ${right},${priceBottom}`} fill={`url(#${gradient})`}/><polyline points={poly} className={styles.line}/><circle cx={x(points.at(-1)!.date)} cy={y(points.at(-1)!.close)} r={3.6} fill="var(--price-chart-color)"/></>}
        {mode==="candles"&&candles.map(bar=>{const xx=x(bar.date),up=bar.close>=bar.open;return <g key={bar.date} className={up?styles.candleUp:styles.candleDown}><line x1={xx} x2={xx} y1={y(bar.high)} y2={y(bar.low)} strokeWidth="1.1"/><rect x={xx-candleWidth/2} width={candleWidth} y={Math.min(y(bar.open),y(bar.close))} height={Math.max(1.3,Math.abs(y(bar.open)-y(bar.close)))}/></g>;})}
        {withVolume&&maxVolume>0&&candles.map(bar=><rect key={bar.date} className={styles.volume} x={x(bar.date)-candleWidth/2} y={bottom-bar.volume/maxVolume*(volumeHeight-4)} width={candleWidth} height={bar.volume/maxVolume*(volumeHeight-4)}/>)}
        {splitMarks.map(s=>{const xx=x(s.date),reverse=s.kind==="reverse",color=reverse?"var(--negative)":"var(--accent)",nearRight=xx>right-130;return <g key={s.date+s.label} data-split-marker={s.kind} pointerEvents="none">
          <title>{s.label} on {fullDate.format(new Date(s.date))}. Prices before this date are adjusted to the new share count.</title>
          <line x1={xx} x2={xx} y1={top+10} y2={priceBottom} stroke={color} strokeWidth="1" strokeDasharray="3 4" opacity=".75"/>
          <circle cx={xx} cy={top+6} r="4" fill={color} stroke="var(--panel)" strokeWidth="1.5"/>
          <text x={nearRight?xx-8:xx+8} y={top+10} textAnchor={nearRight?"end":"start"} fontSize="11" fontWeight="600" fill={color} stroke="var(--panel)" strokeWidth="3" paintOrder="stroke">{s.label}</text>
        </g>;})}
        {active&&<g><line className={styles.crosshair} x1={x(active.date)} x2={x(active.date)} y1={top} y2={bottom}/><line className={styles.crosshair} x1={left} x2={right} y1={y(active.close)} y2={y(active.close)}/><circle cx={x(active.date)} cy={y(active.close)} r={4} fill="var(--price-chart-color)" stroke="var(--panel)" strokeWidth={1.5}/></g>}
      </svg>
      <label className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs muted">
        <span>Inspect daily observations</span>
        <input className="min-h-11 min-w-24 flex-1 cursor-pointer accent-[var(--accent)]" type="range" min={0} max={data.length-1}
          value={cursor==null?data.length-1:Math.min(cursor,data.length-1)}
          aria-valuetext={`${fullDate.format(new Date((active??data.at(-1)!).date))}: ${usd((active??data.at(-1)!).close)}`}
          onChange={event=>setCursor(Number(event.target.value))}/>
      </label>
    </>}
  </div>;
}

export function StockPriceChart({symbol,reading}:{symbol:string;reading:StockPerformanceReading}){
  const [period,setPeriod]=useState<StockChartPeriod>("1y");
  const [mode,setMode]=useState<"line"|"candles">("line");
  const [expanded,setExpanded]=useState(false);
  const {evidence,status}=reading;
  const splitReading=useSplitHistory(symbol);
  const series=useMemo(()=>chartSeries(evidence),[evidence]);
  const points=useMemo(()=>selectChartPeriod(series.points,period),[series.points,period]);
  const candles=useMemo(()=>selectChartPeriod(series.candles,period),[series.candles,period]);
  const actualMode=mode==="candles"&&candles.length>=2?"candles":"line";
  return <section id="performance" className={`panel ${styles.chartPanel}`} aria-labelledby="stock-chart-title">
    <div className={styles.chartHeader}>
      <div className={styles.chartTitle}><h2 id="stock-chart-title">Price history</h2><span className="muted text-xs">{evidence?.source??"Alpaca IEX daily"} · Split-adjusted</span><ReverseSplitBadge warning={splitReading.warning}/></div>
      <div className={styles.chartActions}><div className={styles.chartModes} role="group" aria-label="Chart type">
        <button type="button" aria-pressed={actualMode==="line"} onClick={()=>setMode("line")}>Line</button>
        <button type="button" aria-pressed={actualMode==="candles"} disabled={candles.length<2} title={candles.length<2?"Verified OHLC bars unavailable":undefined} onClick={()=>setMode("candles")}>Candles</button>
      </div><button type="button" className={styles.expand} aria-label={expanded?"Reduce chart":"Expand chart"} title={expanded?"Reduce chart":"Expand chart"} aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d={expanded?"M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5":"M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"}/></svg>
      </button></div>
    </div>
    {status==="loading"?<div className={styles.emptyChart} role="status">Loading verified daily prices…</div>:!points.length?<div className={styles.emptyChart} role="status">{evidence?.reason??"Historical prices unavailable."} No estimated chart is shown.</div>:<ChartObservation key={period+actualMode} points={points} candles={candles} mode={actualMode} period={period} expanded={expanded} symbol={symbol} splits={splitReading.splits}/>}
    <div className={styles.periods} role="group" aria-label="Price history period">{chartPeriods.map(range=>{
      const value=chartReturn(evidence,range.key);
      return <button type="button" key={range.key} aria-pressed={period===range.key} aria-label={range.name+": "+signed(value)} onClick={()=>setPeriod(range.key)}><span>{range.key==="1d"?"Last session":range.label}</span><strong data-direction={direction(value)}>{signed(value)}</strong></button>;
    })}</div>
    <MultiYearReturns evidence={evidence}/>
    <SplitAdjustedNote splits={splitReading.splits} status={splitReading.status}/>
    <div className={styles.chartFoot}><span>Completed daily sessions, not intraday or a live quote. Price returns exclude dividends; IEX covers one exchange.</span>{evidence?.status==="stale"&&<span className="studio-chip" data-tone="warning">Stale history</span>}{evidence?.status==="partial"&&<span className="studio-chip" data-tone="warning">Partial history</span>}</div>
    {evidence?.reason&&evidence.latestClose!=null&&<details className={styles.note}><summary>History coverage details</summary><p>{evidence.reason}</p></details>}
  </section>;
}
