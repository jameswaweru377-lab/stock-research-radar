"use client";

import {useEffect,useRef,useState} from "react";
import type {ChartBar} from "../lib/market/chart-intervals";
import {chartGeometry,chartPrice,chartWindow,moveChartWindow,zoomChartWindow} from "../lib/market/chart-viewport";

type Mode="candles"|"line";
const time=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
const shortTime=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
const shortDate=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const vol=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:8});
const up="#1ba879", down="#e45c69";
const tone=(bar:ChartBar)=>bar.close>=bar.open?up:down;

export function RadarPriceChart({bars,symbol,interval,volumeUnit="shares"}:{bars:ChartBar[];symbol:string;interval:string;volumeUnit?:string}) {
  const host=useRef<HTMLDivElement>(null);
  const drag=useRef<{x:number;moved:boolean}|null>(null);
  const [dimensions,setDimensions]=useState({width:640,height:420});
  const [mode,setMode]=useState<Mode>("candles"),[showVolume,setShowVolume]=useState(true);
  const [count,setCount]=useState<number|null>(null),[anchor,setAnchor]=useState<string|null>(null);
  const [cursor,setCursor]=useState<{index:number;y:number}|null>(null);
  const area=chartGeometry(dimensions.width,dimensions.height,showVolume);
  const {width,height,left,right,top,priceBottom,volumeBottom}=area;
  const visibleCount=count??area.capacity;
  const window=chartWindow(bars,anchor,visibleCount), visible=window.bars;
  const last=visible.at(-1), active=cursor?visible[Math.min(cursor.index,visible.length-1)]:last;
  useEffect(()=>{
    const node=host.current;
    if(!node)return;
    const measure=()=>{const r=node.getBoundingClientRect();if(r.width>0&&r.height>0)setDimensions({width:Math.round(r.width),height:Math.round(r.height)});};
    measure();
    const observer=new ResizeObserver(measure);observer.observe(node);
    return()=>observer.disconnect();
  },[]);
  const shift=(delta:number)=>{setCursor(null);setAnchor(old=>moveChartWindow(bars,old,visibleCount,delta));};
  const zoom=(direction:number)=>{setCursor(null);setCount(zoomChartWindow(visible.length||visibleCount,direction,bars.length)||null);};
  const reset=()=>{setCount(null);setAnchor(null);setCursor(null);};
  const fit=()=>{setCount(bars.length||null);setAnchor(null);setCursor(null);};
  const lo=visible.length?Math.min(...visible.map(b=>b.low)):0,hi=visible.length?Math.max(...visible.map(b=>b.high)):1;
  const pad=Math.max((hi-lo)*.085,hi*.0002,1e-10);
  const min=Math.max(0,lo-pad),max=hi+pad;
  const step=(right-left)/Math.max(1,visible.length);
  const x=(i:number)=>left+(i+.5)*step;
  const y=(n:number)=>top+(max-n)/(max-min)*(priceBottom-top);
  const candleWidth=Math.min(14,Math.max(1,step*.68));
  const maxVol=Math.max(1e-12,...visible.map(b=>b.volume));
  const volumeHeight=Math.max(1,volumeBottom-priceBottom-23);
  const ticks=Math.max(2,Math.floor((right-left)/112));
  const labels=[...new Set(Array.from({length:ticks},(_,i)=>Math.round(i*(Math.max(0,visible.length-1))/(ticks-1))))];
  const gridCount=Math.max(3,Math.floor((priceBottom-top)/70));
  const day = new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",year:"numeric",month:"numeric",day:"numeric"});
  const sameDate=visible.length>0&&day.format(new Date(visible[0].timestamp))===day.format(new Date(last!.timestamp));
  const timeFormatter=sameDate?shortTime:shortDate;

  return <section className="radar-chart-surface" aria-label={symbol+" chart workspace"}>
    <div className="radar-chart-tools">
      <div className="radar-chart-toolgroup" role="group" aria-label="Chart style">
        <button aria-pressed={mode==="candles"} onClick={()=>setMode("candles")}><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><path d="M5 2v3m0 7v5m10-15v7m0 6v3"/><rect x="3" y="5" width="4" height="7" rx=".5"/><rect x="13" y="9" width="4" height="6" rx=".5"/></svg>Candles</button>
        <button aria-pressed={mode==="line"} onClick={()=>setMode("line")}><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><path d="m2 15 5-6 4 3 7-9"/></svg>Line</button>
        <button aria-pressed={showVolume} onClick={()=>setShowVolume(v=>!v)}><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><path d="M4 17V9m6 8V3m6 14v-5"/></svg>Volume</button>
      </div>
      <span className="radar-chart-currency">USD · {interval} · EAT</span>
    </div>
    <div className="radar-chart-readout">
      <strong>{symbol} <span className="muted">/ {interval}</span></strong>
      {active?<><span className="radar-chart-readout-time">{time.format(new Date(active.timestamp))} EAT</span><span>O <b>{chartPrice(active.open)}</b></span><span>H <b>{chartPrice(active.high)}</b></span><span>L <b>{chartPrice(active.low)}</b></span><span>C <b style={{color:tone(active)}}>{chartPrice(active.close)}</b></span><span>Vol <b>{vol(active.volume)}</b> {volumeUnit}</span></>:<span className="muted">Waiting for verified observations</span>}
    </div>
    <div ref={host} className="radar-chart-plot">
      {!last?<div className="radar-chart-empty" role="status">No verified chart observations available.</div>:<svg className="radar-chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={symbol+" "+mode+" price and "+(showVolume?"volume ":"")+"chart; use the arrow keys to pan and plus or minus to zoom"} tabIndex={0}
        onKeyDown={e=>{switch(e.key){case"ArrowLeft":shift(-Math.max(1,Math.round(visible.length/8)));break;case"ArrowRight":shift(Math.max(1,Math.round(visible.length/8)));break;case"+":case"=":zoom(1);break;case"-":zoom(-1);break;case"Home":reset();break;default:return;}e.preventDefault();}}
        onPointerDown={e=>{if(e.button!==0)return;drag.current={x:e.clientX,moved:false};e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerUp={e=>{drag.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}
        onPointerCancel={()=>{drag.current=null;setCursor(null);}}
        onPointerLeave={()=>{if(!drag.current)setCursor(null);}}
        onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;
          if(drag.current){const dx=e.clientX-drag.current.x,delta=Math.trunc(dx/Math.max(4,step));if(delta!==0){drag.current.x=e.clientX;drag.current.moved=true;shift(-delta);return;}if(drag.current.moved)return;}
          if(px<left||px>=right||py<top||py>volumeBottom){setCursor(null);return;}
          setCursor({index:Math.max(0,Math.min(visible.length-1,Math.floor((px-left)/step))),y:py});
        }}>
        {Array.from({length:gridCount+1},(_,i)=>{const f=i/gridCount,py=top+(priceBottom-top)*f;return <g key={i}><line className="radar-chart-grid" x1={left} x2={right} y1={py} y2={py}/><text x={right+8} y={py+4} className="radar-chart-axis">{chartPrice(max-(max-min)*f)}</text></g>;})}
        {labels.map(i=>{const b=visible[i];return <g key={i}><line className="radar-chart-grid" x1={x(i)} x2={x(i)} y1={top} y2={volumeBottom}/><text x={Math.max(left+35,Math.min(right-35,x(i)))} y={height-10} textAnchor="middle" className="radar-chart-axis">{timeFormatter.format(new Date(b.timestamp))}</text></g>;})}
        <path className="radar-chart-boundary" d={`M${right} 0 V${volumeBottom+5} H${left}`}/>
        {showVolume&&<><line className="radar-chart-boundary" x1={left} x2={right} y1={priceBottom+9} y2={priceBottom+9}/><text x={left+4} y={priceBottom+24} className="radar-chart-axis">Volume</text></>}
        {visible.map((b,i)=><g key={b.timestamp+":"+i}>
          {mode==="candles"&&<><line x1={x(i)} x2={x(i)} y1={y(b.high)} y2={y(b.low)} stroke={tone(b)}/><rect x={x(i)-candleWidth/2} y={Math.min(y(b.open),y(b.close))} width={candleWidth} height={Math.max(1,Math.abs(y(b.close)-y(b.open)))} fill={tone(b)} rx=".5"/></>}
          {showVolume&&<rect x={x(i)-candleWidth/2} y={volumeBottom-b.volume/maxVol*volumeHeight} width={candleWidth} height={b.volume/maxVol*volumeHeight} fill={tone(b)} opacity=".47"/>}
        </g>)}
        {mode==="line"&&<><polyline points={visible.map((b,i)=>x(i)+","+y(b.close)).join(" ")} fill="none" stroke="var(--accent)" strokeWidth="2"/>{visible.length===1&&<circle cx={x(0)} cy={y(last.close)} r="3" fill="var(--accent)"/>}</>}
        <line x1={left} x2={right} y1={y(last.close)} y2={y(last.close)} stroke={tone(last)} strokeDasharray="4 4" opacity=".8"/>
        <rect x={right+2} y={y(last.close)-10} width={width-right-4} height="21" rx="4" fill={tone(last)}/>
        <text x={right+7} y={y(last.close)+4} fontSize="11" fontWeight="650" fill="#fff">{chartPrice(last.close)}</text>
        {cursor&&active&&<g><line className="radar-chart-crosshair" x1={x(Math.min(cursor.index,visible.length-1))} x2={x(Math.min(cursor.index,visible.length-1))} y1={top} y2={volumeBottom}/>{cursor.y<=priceBottom&&<><line className="radar-chart-crosshair" x1={left} x2={right} y1={cursor.y} y2={cursor.y}/><rect x={right+2} y={cursor.y-10} width={width-right-4} height="21" rx="3" fill="var(--ink)"/><text x={right+7} y={cursor.y+4} fontSize="11" fill="var(--panel)">{chartPrice(max-(cursor.y-top)/(priceBottom-top)*(max-min))}</text></>}</g>}
      </svg>}
    </div>
    <div className="radar-chart-footer">
      <div className="radar-chart-toolgroup" aria-label="Chart navigation" role="group">
        <button type="button" aria-label="Pan to older candles" title="Older candles" disabled={window.start===0} onClick={()=>shift(-Math.max(1,Math.round(visible.length/3)))}>←</button>
        <button type="button" aria-label="Pan to newer candles" title="Newer candles" disabled={window.end===bars.length} onClick={()=>shift(Math.max(1,Math.round(visible.length/3)))}>→</button>
        <button type="button" aria-label="Zoom out" disabled={visible.length>=bars.length} onClick={()=>zoom(-1)}>−</button>
        <button type="button" aria-label="Zoom in" disabled={visible.length<=8} onClick={()=>zoom(1)}>+</button>
        <button type="button" disabled={!bars.length} onClick={fit}>Fit all</button>
        <button type="button" aria-pressed={anchor===null} disabled={!bars.length} onClick={reset}>Latest</button>
      </div>
      <span className="muted">{visible.length}/{bars.length} observed bars · Gaps omitted · EAT</span>
    </div>
  </section>;
}
