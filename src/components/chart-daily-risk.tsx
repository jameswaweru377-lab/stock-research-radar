"use client";

import {useEffect,useState} from "react";
import {chartDailyRisk,dailyTrendSummary,type ChartDailyRiskReading} from "../lib/market/chart-daily-risk";
import {lastCompletedSipSession} from "../lib/studio/market-session";

export function ChartDailyRisk({symbol,now,replay,adxOn,atrOn}:{
 symbol:string;now?:number;replay:boolean;adxOn:boolean;atrOn:boolean;
}){
 const session=!replay&&now!==undefined?lastCompletedSipSession(new Date(now)):null;
 const key=session?symbol+":"+session:null;
 const [result,setResult]=useState<{key:string;reading:ChartDailyRiskReading|null}|null>(null);
 useEffect(()=>{
  if(!key||!session)return;
  const controller=new AbortController();
  const publish=(reading:ChartDailyRiskReading|null)=>{
   if(!controller.signal.aborted)setResult({key,reading});
  };
  const query=new URLSearchParams({symbol,session,kind:"daily"});
  void fetch("/api/market/overview-history?"+query,{cache:"no-store",signal:controller.signal})
   .then(response=>response.ok?response.json():null)
   .then(data=>publish(chartDailyRisk(data,session)),()=>publish(null));
  return ()=>controller.abort();
 },[key,session,symbol]);
 const settled=result?.key===key;
 const reading=settled?result?.reading:null;
 const fallback=replay?"Daily context is unavailable during replay.":!session||settled?"Daily context unavailable.":"Loading daily context…";
 if(!reading)return <div role="group" aria-label="Daily chart summary" className="radar-volume-legend">{fallback}</div>;
 const summary=dailyTrendSummary(reading);
 const strength=adxOn&&reading.adx!==null?(reading.adx>=25?"Strong trend":"Weak trend"):null;
 const number=(value:number|null)=>value!==null&&Number.isFinite(value)?value.toFixed(2):"Unavailable";
 return <section aria-label="Daily chart summary" className="radar-volume-legend"
  title={reading.source+" · last completed daily session, independent of chart timeframe"}
  style={{display:"grid",height:"auto",gap:4,maxWidth:"min(330px,100%)",padding:"5px 8px",background:"var(--panel, Canvas)",color:"var(--ink, CanvasText)",border:"1px solid var(--line)",borderRadius:6,whiteSpace:"normal"}}>
  <span className="muted">Daily · last completed session ({reading.session})</span>
  {(summary.badges.length>0||strength)&&<div style={{display:"flex",flexWrap:"wrap",gap:"4px 6px"}}>
   {summary.badges.map(b=><b key={b.text} style={{padding:"1px 5px",borderRadius:4,background:"var(--pane)",color:b.tone==="up"?"var(--green)":b.tone==="down"?"var(--red)":"var(--ink)"}}>{b.text}</b>)}
   {strength&&<b title="ADX measures trend strength, not direction" style={{padding:"1px 5px",borderRadius:4,background:"var(--pane)"}}>{strength}</b>}
  </div>}
  <span>{summary.description}{strength?" ADX measures strength, not direction.":""}</span>
  <details style={{pointerEvents:"auto"}}>
   <summary style={{cursor:"pointer"}}>Show daily numbers</summary>
   <div>Close {number(reading.close)} · SMA 20 {number(reading.sma20)} · SMA 50 {number(reading.sma50)}</div>
   {adxOn&&<div>ADX 14 {number(reading.adx)}</div>}
   {atrOn&&<div>ATR 14 {reading.atr!==null&&reading.atrPct!==null?"$"+number(reading.atr)+" · "+number(reading.atrPct)+"%":"Unavailable"} <span className="muted">Recent daily range, not direction</span></div>}
  </details>
 </section>;
}
