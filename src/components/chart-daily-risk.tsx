"use client";

import {useEffect,useState} from "react";
import {chartDailyRisk,type ChartDailyRiskReading} from "../lib/market/chart-daily-risk";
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
 const fallback=replay?"Unavailable during replay":!session||settled?"Unavailable":"Loading";
 return <div role="group" aria-label="Daily risk indicators" className="radar-volume-legend"
  title={reading?reading.source+" · latest completed daily bar, not the chart timeframe or crosshair":undefined}
  style={{display:"flex",flexWrap:"wrap",gap:"4px 12px"}}>
  <span className="muted">Daily context{reading?" · "+reading.session:""}</span>
  {adxOn&&<span title="ADX: trend strength, not direction">ADX 14 <b>{reading?.adx?.toFixed(2)??fallback}</b></span>}
  {atrOn&&<span title="ATR: average true range, not direction">ATR 14 <b>{reading?.atr!=null&&reading.atrPct!=null
   ?"$"+reading.atr.toFixed(2)+" · "+reading.atrPct.toFixed(2)+"%":fallback}</b></span>}
 </div>;
}
