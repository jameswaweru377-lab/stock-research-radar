"use client";
import {useEffect,useMemo,useState} from "react";
import {currentSessionQuote,type SessionQuote} from "../lib/market/session-quote";
import {marketSnapshotEvidence} from "../lib/market/snapshot-display";
import {marketSessionState} from "../lib/studio/market-session";

/** A bounded quote-only refresh, independent of financial screening and AI. */
export function useSessionQuoteReading(symbols:readonly string[],interval=600_000,readExtendedSnapshot=false){
 const key=[...new Set(symbols.filter(s=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(s)))].slice(0,40).sort().join(",");
 const [state,setState]=useState<{key:string;quotes:Record<string,unknown>;now:number}>({key:"",quotes:{},now:0});
 useEffect(()=>{
  const list=key?key.split(","):[];
  const controller=new AbortController();
  let inFlight=false,last=0;
  async function tick(){
   if(controller.signal.aborted||document.visibilityState!=="visible")return;
   const now=Date.now();
   setState(s=>({...s,now}));
   const session = marketSessionState(new Date(now));
   const refreshing = session === "regular" || readExtendedSnapshot && (session === "pre-market" || session === "after-hours");
   if ((!refreshing && (!readExtendedSnapshot || last !== 0)) || !list.length || inFlight || now-last<interval) return;
   last=now;inFlight=true;
   const quotes:Record<string,unknown>={};
   try{
    for(let i=0;i<list.length;i+=30){
     const batch=list.slice(i,i+30);
     const res=await fetch("/api/market/quotes?symbols="+encodeURIComponent(batch.join(",")),{cache:"no-store",signal:controller.signal});
     if(!res.ok){if([401,403,429].includes(res.status))break;continue;}
     const data:unknown=await res.json();
     if(!data||typeof data!=="object")continue;
     const payload=data as {status?:unknown;source?:unknown;quotes?:Record<string,unknown>};
     if (payload.status !== "ok" || !payload.quotes || typeof payload.quotes !== "object") continue;
     if (payload.source !== "Alpaca IEX" && !(readExtendedSnapshot && payload.source === "Alpaca consolidated delayed SIP")) continue;
     for(const symbol of batch)if(Object.hasOwn(payload.quotes,symbol))quotes[symbol]=payload.quotes[symbol];
    }
   }catch{}finally{
    inFlight=false;
    if(!controller.signal.aborted)setState({key,quotes,now:Date.now()});
   }
  }
  void tick();
  const timer=window.setInterval(tick,60_000);
  document.addEventListener("visibilitychange",tick);
  return ()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",tick);};
 },[key,interval,readExtendedSnapshot]);
 const reading=useMemo(()=>{
  const result:Record<string,SessionQuote>={};
  const snapshots:Record<string,NonNullable<ReturnType<typeof marketSnapshotEvidence>>>={};
  if(state.key!==key)return {quotes:result,snapshots};
  for(const symbol of key.split(",")){
   const quote=currentSessionQuote(state.quotes[symbol],symbol,new Date(state.now));
   if(quote)result[symbol]=quote;
   const snapshot=marketSnapshotEvidence(state.quotes[symbol],symbol,readExtendedSnapshot);
   if(snapshot)snapshots[symbol]=snapshot;
  }
  return {quotes:result,snapshots};
 },[state,key,readExtendedSnapshot]);
 return {...reading,checkedAt:state.now};
}
export function useSessionQuotes(symbols:readonly string[],interval=600_000){return useSessionQuoteReading(symbols,interval).quotes;}
export const useQuoteReadings=useSessionQuoteReading;
