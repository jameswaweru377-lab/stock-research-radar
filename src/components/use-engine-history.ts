"use client";
import {useEffect,useMemo,useState} from "react";
import type {ChartBar} from "../lib/market/chart-intervals";

/**
 * Extra earlier bars for a model that needs more history than the chart shows (the Sweep CISD engine
 * on a one-day intraday chart). TradingView runs such scripts on days of bars; with only today's
 * session the engine finds few setups and its statistics are near empty. Fetched once per symbol
 * and interval, only when enabled, and only bars older than the chart's first bar are added.
 */
export function useEngineHistory(symbol:string,interval:string,adjustment:string,current:readonly ChartBar[],enabled:boolean){
 const key=symbol+":"+interval+":"+adjustment;
 const [stored,setStored]=useState<{key:string;bars:ChartBar[]}|null>(null);
 const intraday=/^\d+m$|^\d+h$/.test(interval);
 useEffect(()=>{
  if(!enabled||!intraday||!symbol)return;
  const controller=new AbortController();
  fetch("/api/market/chart?"+new URLSearchParams({symbol,interval,range:"recent",adjustment}),{signal:controller.signal})
   .then(r=>r.json()).then((data:{status?:string;bars?:ChartBar[]})=>{if(!controller.signal.aborted&&data.status==="ok"&&Array.isArray(data.bars))setStored({key,bars:data.bars});})
   .catch(()=>undefined);
  return()=>controller.abort();
 },[key,enabled,intraday,symbol,interval,adjustment]);
 return useMemo(()=>{
  const first=current[0]?.timestamp;
  const earlier=enabled&&stored?.key===key&&first?stored.bars.filter(b=>b.timestamp<first):[];
  return {bars:earlier.length?[...earlier,...current]:current as ChartBar[],prefix:earlier.length};
 },[stored,key,current,enabled]);
}
