"use client";

import {useEffect,useState} from "react";
import styles from "./notification-center.module.css";

type Close = {timestamp:string; close:number};
type Trend = {bars:Close[]; source:string};

export function noticeTrend(data:unknown,symbol:string):Trend|null{
 if(!data||typeof data!=="object")return null;
 const {status,symbol:listed,source,bars}=data as {status?:unknown;symbol?:unknown;source?:unknown;bars?:unknown};
 if(status!=="ok"||listed!==symbol||typeof source!=="string"||!source.trim()||!Array.isArray(bars)||bars.length<3||bars.length>20)return null;
 const valid:Close[]=[];
 for(const bar of bars){
  if(!bar||typeof bar.timestamp!=="string"||!/^\d{4}-\d{2}-\d{2}T00:00:00Z$/.test(bar.timestamp)||!Number.isFinite(Date.parse(bar.timestamp))||
   typeof bar.close!=="number"||!Number.isFinite(bar.close)||bar.close<=0||(valid.at(-1)?.timestamp??"")>=bar.timestamp)return null;
  valid.push({timestamp:bar.timestamp,close:bar.close});
 }
 return {bars:valid,source};
}

export function NoticePriceTrend({symbol}:{symbol:string}){
 const [trend,setTrend]=useState<Trend|null|undefined>(undefined);
 useEffect(()=>{
  const controller=new AbortController();
  const query=new URLSearchParams({symbol,kind:"daily",days:"20"});
  fetch("/api/market/overview-history?"+query,{cache:"no-store",signal:controller.signal})
   .then(async res=>{
    if(!res.ok){await res.body?.cancel().catch(()=>{});return null;}
    return noticeTrend(await res.json(),symbol);
   })
   .then(data=>{if(!controller.signal.aborted)setTrend(data);})
   .catch(()=>{if(!controller.signal.aborted)setTrend(null);});
  return ()=>controller.abort();
 },[symbol]);
 if(trend===undefined)return <small className={styles.trend} role="status">Loading recent prices…</small>;
 if(!trend)return <small className={styles.trend} role="status">Recent price history is unavailable.</small>;
 const {bars,source}=trend,first=bars[0],last=bars[bars.length-1];
 const min=Math.min(...bars.map(bar=>bar.close)),max=Math.max(...bars.map(bar=>bar.close));
 const points=bars.map((bar,i)=>[2+316*i/(bars.length-1),max===min?27:5+43*(max-bar.close)/(max-min)].join(","));
 const direction=last.close>first.close?"up":last.close<first.close?"down":"flat";
 const from=first.timestamp.slice(0,10),to=last.timestamp.slice(0,10);
 const price=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
 return <figure className={styles.trend} data-direction={direction}>
  <svg viewBox="0 0 320 53" preserveAspectRatio="none" aria-hidden="true">
   <polygon points={`2,53 ${points.join(" ")} 318,53`} fill="currentColor" opacity=".12"/>
   <polyline points={points.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.4" vectorEffect="non-scaling-stroke"/>
  </svg>
  <figcaption><span>Recent daily closes · {source}</span><span>{from} to {to} · {price.format(first.close)} → {price.format(last.close)}</span></figcaption>
 </figure>;
}
