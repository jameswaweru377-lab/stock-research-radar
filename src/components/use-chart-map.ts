"use client";
import {useEffect,useState} from "react";
import type {ChartMapReading} from "../lib/market/chart-map";

export function useChartMap(symbol:string,interval:string,adjustment:string,enabled:boolean){
 const key=symbol+":"+interval+":"+adjustment;
 const [state,setState]=useState<{key:string;data:ChartMapReading}|null>(null);
 useEffect(()=>{
  if(!enabled)return;
  const controller=new AbortController();
  let busy=false;
  const load=async()=>{
   if(busy||document.visibilityState==="hidden")return;
   busy=true;
   try{
    const url="/api/market/chart-map?"+new URLSearchParams({symbol,interval,adjustment});
    const response=await fetch(url,{signal:controller.signal,cache:"no-store"});
    if(!response.ok)throw Error("Map unavailable");
    const data=await response.json() as ChartMapReading;
    if(!controller.signal.aborted)setState(Array.isArray(data.bars)&&Array.isArray(data.previous)&&Number.isFinite(Date.parse(data.asOf))&&data.source?.startsWith("Alpaca SIP")?{key,data}:null);
   }catch{if(!controller.signal.aborted)setState(null);}finally{busy=false;}
  };
  void load();const timer=window.setInterval(load,300000);
  const wake=()=>{if(document.visibilityState==="visible")void load();};
  document.addEventListener("visibilitychange",wake);
  return()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",wake);};
 },[symbol,interval,adjustment,enabled,key]);
 return enabled&&state?.key===key?state.data:null;
}
