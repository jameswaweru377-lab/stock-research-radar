"use client";
import {useEffect,useState} from "react";
import {RISK_INTERVAL,RISK_MAX_SYMBOLS,RISK_SOURCE,regularSessionExpected,type RiskReading,type RiskSignal} from "../lib/studio/intraday-risk";
const valid=(v:unknown):v is RiskReading=>{
 if(!v||typeof v!=="object")return false;
 const r=v as RiskReading;
 return r.source===RISK_SOURCE&&Number.isFinite(Date.parse(r.checkedAt))&&typeof r.sessionExpected==="boolean"&&!!r.signals&&typeof r.signals==="object"&&Object.keys(r.signals).length<=RISK_MAX_SYMBOLS&&Object.entries(r.signals).every(([s,x])=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(s)&&x&&["ok","review","unavailable"].includes(x.status)&&(x.asOf===null||Number.isFinite(Date.parse(x.asOf)))&&[x.change30m,x.change60m,x.drawdown].every(n=>n===null||Number.isFinite(n)));
};
export function useIntradayRisk(){
 const [state,setState]=useState<{reading:RiskReading|null;now:number;holds:Record<string,RiskSignal>;label:string}>(()=>({reading:null,now:Date.now(),holds:{},label:"Checking intraday price risk · Alpaca IEX"}));
 useEffect(()=>{
  let active=true,controller:AbortController|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  let failures=0,next=0;
  const schedule=()=>{clearTimeout(timer);if(active&&document.visibilityState==="visible"&&!controller)timer=setTimeout(run,Math.max(0,next-Date.now()));};
  async function run(){
   if(controller||!active||document.visibilityState!=="visible")return;
   const c=new AbortController();controller=c;
   const timeout=setTimeout(()=>c.abort(),20_000);
   let reading:RiskReading|null=null;
   const session=regularSessionExpected(new Date());
   try{
    if(session){const res=await fetch("/api/studio/intraday-risk",{cache:"no-store",signal:c.signal});const data:unknown=res.ok?await res.json():null;if(valid(data))reading=data;}
   }catch{}finally{
    clearTimeout(timeout);
    if(controller!==c||!active)return;
    controller=undefined;
    const now=Date.now();
    const fresh=reading&&now-Date.parse(reading.checkedAt)<=3*RISK_INTERVAL&&now-Date.parse(reading.checkedAt)>=-RISK_INTERVAL?reading:null;
    failures=session&&!fresh?failures+1:0;
    next=now+Math.min(5,2**Math.min(failures,3))*RISK_INTERVAL;
    setState(previous=>{
     const holds=Object.fromEntries(Object.entries(previous.holds).filter(([,s])=>now-Date.parse(s.asOf??"")<24*60*RISK_INTERVAL));
     for(const [symbol,signal] of Object.entries(fresh?.signals??{}))if(signal.status==="review")holds[symbol]=signal;
     const flagged=Object.entries(fresh?.signals??{}).filter(([,s])=>s.status==="review").map(([symbol])=>symbol);
     const checked=Object.values(fresh?.signals??{}).filter(s=>s.status!=="unavailable").length;
     return {reading:fresh,now,holds,label:!session?"Intraday checks resume during regular US trading hours.":fresh?`Price risk checked ${new Date(fresh.checkedAt).toLocaleTimeString("en-KE",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit"})} EAT · ${checked} symbols with usable IEX observations · ${flagged.length?flagged.length+" risk flags ("+flagged.slice(0,6).join(", ")+(flagged.length>6?", …":"")+") · ":""}checks every minute while visible`:"Intraday price-risk evidence unavailable · retrying with cooldown"};
    });
    schedule();
   }
  }
  const visibility=()=>{if(document.visibilityState!=="visible"){clearTimeout(timer);const c=controller;controller=undefined;c?.abort();}else{setState(s=>({...s,now:Date.now()}));schedule();}};
  document.addEventListener("visibilitychange",visibility);schedule();
  return()=>{active=false;clearTimeout(timer);controller?.abort();document.removeEventListener("visibilitychange",visibility);};
 },[]);
 return state;
}
