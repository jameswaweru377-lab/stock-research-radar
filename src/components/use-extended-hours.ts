"use client";
import {useEffect,useState} from "react";
import {shouldRefreshExtended,type ExtendedHoursReading} from "../lib/market/extended-hours";
export function useExtendedHours(symbol:string,session:string|null){
 const key=symbol+":"+session;
 const [state,setState]=useState<{key:string;reading:ExtendedHoursReading}|null>(null);
 useEffect(()=>{
  if(!session)return;
  const c=new AbortController();let pending=false,last=0,previousActive=false;
  async function load(){
   if(pending||document.visibilityState!=="visible"||c.signal.aborted)return;
   pending=true;last=Date.now();
   try{const res=await fetch("/api/market/extended-hours?"+new URLSearchParams({symbol,session:session!}),{signal:c.signal,cache:"no-store"});const reading=await res.json() as ExtendedHoursReading;
    if(!c.signal.aborted&&res.ok&&reading.status==="ok"&&reading.symbol===symbol&&reading.session===session&&Array.isArray(reading.bars))setState({key,reading});
   }catch{}finally{pending=false;}
  }
  const tick=()=>{const active=shouldRefreshExtended();if((active||previousActive)&&Date.now()-last>=60_000)void load();previousActive=active;};
  void load();const timer=window.setInterval(tick,60_000);
  const wake=()=>{if(shouldRefreshExtended()&&Date.now()-last>=60_000)void load();};
  document.addEventListener("visibilitychange",wake);
  return()=>{c.abort();clearInterval(timer);document.removeEventListener("visibilitychange",wake);};
 },[symbol,session,key]);
 return state?.key===key?state.reading:null;
}
