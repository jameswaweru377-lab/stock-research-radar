"use client";
import { useEffect,useId,useRef,useState } from "react";
import type { ChartBar } from "../lib/market/chart-intervals";
import {extendedBar,sessionBands,sessionLineRuns} from "../lib/market/stock-chart-session";
import { displayPrice,movement } from "./symbol-research";
import { ChartCommandIcon } from "./chart-command-icon";
import Link from "next/link";

/** An original compact Radar area chart, using actual timestamped observations only. */
export function OverviewAreaChart({symbol,bars,source,previousClose,change,fullHref,loading=false,extendedHours=false}:{symbol:string;bars:ChartBar[];source:string|null|undefined;previousClose?:number|null;change?:number|null;fullHref:string;loading?:boolean;extendedHours?:boolean}){
 const [cursor,setCursor]=useState<number|null>(null),[width,setWidth]=useState(1000),id=useId(),svg=useRef<SVGSVGElement>(null),container=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!container.current)return;const el=container.current;const measure=()=>setWidth(Math.max(260,Math.floor(el.clientWidth-24)));measure();const ro=new ResizeObserver(measure);ro.observe(el);return()=>ro.disconnect();},[]);
 const height=width<500?210:300,pad=12,right=width-(width<500?66:85),bottom=height-26;
 const points=bars.filter(b=>Number.isFinite(b.close)&&b.close>0&&Number.isFinite(Date.parse(b.timestamp)));
 const ref=previousClose!=null&&Number.isFinite(previousClose)&&previousClose>0?previousClose:null;
 const values=points.map(b=>b.close);if(ref)values.push(ref);
 const min=Math.min(...values),max=Math.max(...values),margin=Math.max((max-min)*.12,max*.001),lo=min-margin,hi=max+margin;
 const x=(i:number)=>pad+(right-pad)*i/Math.max(points.length-1,1);
 const y=(v:number)=>bottom-(v-lo)/(hi-lo)*(bottom-pad);
 const isExtended=(b:ChartBar)=>extendedBar(b,"1m",extendedHours);
 const last=points.at(-1),first=points[0],active=cursor===null?null:points[Math.min(cursor,points.length-1)];
 const direction=movement(change??(last&&first?last.close-first.close:null));
 const snapshot=()=>{if(!svg.current)return;const clone=svg.current.cloneNode(true) as SVGSVGElement;const cs=getComputedStyle(svg.current);clone.setAttribute("xmlns","http://www.w3.org/2000/svg");for(const p of ["--radar-area-color","--radar-market-muted","--radar-market-border","--radar-market-panel","--radar-market-text"])clone.style.setProperty(p,cs.getPropertyValue(p));clone.style.background=cs.getPropertyValue("--radar-market-panel");const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)],{type:"image/svg+xml"}));const a=document.createElement("a");a.href=url;a.download=symbol.replace("/","-")+"-price.svg";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <div ref={container} className="radar-overview-chart" data-move={direction}>
 <div className="radar-overview-chart-tools"><span className="muted">{source??"Price history"} {active&&<> · {new Date(active.timestamp).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"})} EAT · {displayPrice(active.close)} USD</>}</span><Link href={fullHref} prefetch={false} className="control">Full chart ↗</Link><button className="control" disabled={points.length<2} onClick={snapshot} aria-label="Download chart snapshot" title="Download chart snapshot"><ChartCommandIcon name="export"/></button></div>
 {points.length<2?<div className="radar-overview-chart-empty" role="status">{loading?"Checking price history…":"Verified price history unavailable for this period."}</div>:
 <svg ref={svg} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={symbol+" historical area chart"} tabIndex={0} onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect();setCursor(Math.max(0,Math.min(points.length-1,Math.round(((e.clientX-r.left)/r.width*width-pad)/(right-pad)*(points.length-1)))));}} onPointerLeave={()=>setCursor(null)} onBlur={()=>setCursor(null)} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setCursor(v=>Math.max(0,Math.min(points.length-1,(v??points.length-1)+(e.key==="ArrowLeft"?-1:1))));}}}>
 <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--radar-area-color)" stopOpacity=".22"/><stop offset="1" stopColor="var(--radar-area-color)" stopOpacity=".02"/></linearGradient></defs>
 {sessionBands(points,isExtended).map(b=><rect key={b.start} data-session-band="extended" x={Math.max(pad,x(b.start)-(right-pad)/Math.max(points.length-1,1)/2)} y={pad} width={Math.min(right,x(b.end-1)+(right-pad)/Math.max(points.length-1,1)/2)-Math.max(pad,x(b.start)-(right-pad)/Math.max(points.length-1,1)/2)} height={bottom-pad} fill="#8793a4" opacity=".1"/>)}
 {[0,1,2,3,4].map(i=>{const value=lo+(hi-lo)*i/4;return <g key={i}><line x1={pad} x2={right} y1={y(value)} y2={y(value)} stroke="var(--radar-market-border)"/><text x={right+8} y={y(value)+4} fontSize="13" fill="var(--radar-market-muted)">{displayPrice(value)}</text></g>;})}
 {sessionLineRuns(points,isExtended).map(run=>{const line=points.slice(run.start,run.end).map((b,i)=>x(i+run.start)+","+y(b.close)).join(" ");return <g key={run.start} data-session={run.extended?"extended":undefined}><polygon points={`${x(run.start)},${bottom} ${line} ${x(run.end-1)},${bottom}`} fill={run.extended?"#8793a4":`url(#${id})`} opacity={run.extended?.14:1}/><polyline stroke={run.extended?"#8793a4":"var(--radar-area-color)"} strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" points={line}/></g>;})}
 {ref&&<g><line x1={pad} x2={right} y1={y(ref)} y2={y(ref)} stroke="var(--radar-market-muted)" strokeDasharray="4 4"/><text x={right-5} y={y(ref)-6} textAnchor="end" fill="var(--radar-market-muted)" fontSize="12">Previous close {displayPrice(ref)}</text></g>}
 {(width<500?[0,.5,1]:[0,.25,.5,.75,1]).map(f=>{const i=Math.round((points.length-1)*f);return <text key={f} x={x(i)} y={height-6} textAnchor={f===0?"start":f===1?"end":"middle"} fill="var(--radar-market-muted)" fontSize="12">{new Intl.DateTimeFormat("en-GB",Date.parse(last!.timestamp)-Date.parse(first!.timestamp)<86400000?{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Nairobi"}:{month:"short",day:"numeric",timeZone:"UTC"}).format(new Date(points[i].timestamp))}</text>;})}
 {cursor!==null&&active&&<g><line x1={x(Math.min(cursor,points.length-1))} x2={x(Math.min(cursor,points.length-1))} y1={pad} y2={bottom} stroke="var(--radar-market-muted)" strokeDasharray="3 3"/><circle cx={x(Math.min(cursor,points.length-1))} cy={y(active.close)} r="4" fill={isExtended(active)?"#8793a4":"var(--radar-area-color)"}/></g>}
 </svg>}
 </div>;
}
