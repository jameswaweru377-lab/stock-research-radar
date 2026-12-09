"use client";
import {useEffect,useState} from "react";
import type {ChartBar} from "../lib/market/chart-intervals";
import {stockBarDate} from "../lib/market/stock-chart-session";
import {marketSessionState,marketSessionTradingDate} from "../lib/studio/market-session";

export type LiveIntraday={symbol:string;date:string;bars:ChartBar[];feed:string;source:string;fetchedAt:number};

/** Bars of the trading day that is running now (pre-market, regular, after-hours, overnight),
 * from the same feed the full chart uses (SIP history + IEX live in the regular session).
 * Null when the market is closed or today's session is already the completed one. */
export function liveDayBars(raw:unknown,date:string):ChartBar[]{
 if(!Array.isArray(raw))return [];
 return (raw as ChartBar[]).filter(b=>b&&typeof b.timestamp==="string"&&Number.isFinite(b.close)&&b.close>0&&stockBarDate(b.timestamp)===date)
  .sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
}

export function useLiveIntraday(symbol:string,completedSession:string|null){
 const [live,setLive]=useState<LiveIntraday|null>(null);
 useEffect(()=>{
  let stop=false,busy=false;const controller=new AbortController();
  const tick=async()=>{
   if(stop||busy||document.hidden)return;
   const now=new Date(),state=marketSessionState(now),date=marketSessionTradingDate(now);
   if(state==="closed"||!date||(completedSession!==null&&date<=completedSession)){setLive(null);return;}
   busy=true;
   try{
    const r=await fetch("/api/market/chart?"+new URLSearchParams({symbol,interval:"1m",range:"1d",feed:"auto",adjustment:"split"}),{cache:"no-store",signal:controller.signal});
    if(!r.ok){await r.body?.cancel().catch(()=>{});return;}
    const d=await r.json();if(stop||d?.status!=="ok")return;
    const bars=liveDayBars(d.bars,date);
    setLive(bars.length?{symbol,date,bars,feed:String(d.feed??""),source:String(d.source??"Alpaca"),fetchedAt:Date.now()}:null);
   }catch{/* keep the last good reading */}finally{busy=false;}
  };
  void tick();
  const regular=()=>marketSessionState(new Date())==="regular";
  let timer=window.setTimeout(function loop(){void tick();timer=window.setTimeout(loop,regular()?5000:30000);},regular()?5000:30000);
  const onVisible=()=>{if(!document.hidden)void tick();};
  document.addEventListener("visibilitychange",onVisible);
  return()=>{stop=true;controller.abort();clearTimeout(timer);document.removeEventListener("visibilitychange",onVisible);};
 },[symbol,completedSession]);
 return live?.symbol===symbol?live:null;
}
