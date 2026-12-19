"use client";
import {sharedFetch} from "../lib/shared-fetch";
import {useEffect,useMemo,useState} from "react";
import {currentSessionQuote,lastCloseQuote,type SessionQuote} from "../lib/market/session-quote";
import {snapshotCandleChange} from "../lib/market/display-session-change";
import type {AlpacaQuote} from "../lib/market/alpaca";
import {marketSnapshotEvidence} from "../lib/market/snapshot-display";
import {marketSessionState} from "../lib/studio/market-session";

/** A bounded quote-only refresh, independent of financial screening and AI.
 * lastClose: outside regular hours, show the last full session's close-to-close move (watchlists). */
export function useSessionQuoteReading(symbols:readonly string[],interval=600_000,lastClose=false){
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
   const session=marketSessionState(new Date(now));
   if((session==="closed"&&last!==0)||!list.length||inFlight||now-last<interval)return;
   last=now;inFlight=true;
   const quotes:Record<string,unknown>={};
   try{
    for(let i=0;i<list.length;i+=30){
     const batch=list.slice(i,i+30);
     const res=await sharedFetch("/api/market/quotes?symbols="+encodeURIComponent(batch.join(",")),{cache:"no-store",signal:controller.signal});
     if(!res.ok){if([401,403,429].includes(res.status))break;continue;}
     const data:unknown=await res.json();
     if(!data||typeof data!=="object")continue;
     const payload=data as {status?:unknown;quotes?:Record<string,unknown>};
     if(payload.status!=="ok"||!payload.quotes||typeof payload.quotes!=="object")continue;
     for(const symbol of batch)if(Object.hasOwn(payload.quotes,symbol))quotes[symbol]=payload.quotes[symbol];
    }
   }catch{}finally{
    inFlight=false;
    if(!controller.signal.aborted)setState(previous=>({key,quotes:{...(previous.key===key?previous.quotes:{}),...quotes},now:Date.now()}));
   }
  }
  void tick();
  const timer=window.setInterval(tick,Math.min(interval,60_000));
  document.addEventListener("visibilitychange",tick);
  return ()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",tick);};
 },[key,interval]);
 const reading=useMemo(()=>{
  const result:Record<string,SessionQuote>={};
  const snapshots:Record<string,NonNullable<ReturnType<typeof marketSnapshotEvidence>>>={};
  const candleChanges: Record<string,NonNullable<ReturnType<typeof snapshotCandleChange>>>={};
  if(state.key!==key)return {quotes:result,snapshots,candleChanges};
  for(const symbol of key.split(",")){
   const at=new Date(state.now),live=currentSessionQuote(state.quotes[symbol],symbol,at),quote=lastClose?lastCloseQuote(state.quotes[symbol],live,at):live;
   if(quote)result[symbol]=quote;
   const snapshot=marketSnapshotEvidence(state.quotes[symbol],symbol);
   if(snapshot){
    snapshots[symbol]=snapshot;
    const change=snapshotCandleChange(state.quotes[symbol] as AlpacaQuote);
    if(change)candleChanges[symbol]=change;
   }
  }
  return {quotes:result,snapshots,candleChanges};
 },[state,key,lastClose]);
 return {...reading,checkedAt:state.now};
}
export function useSessionQuotes(symbols:readonly string[],interval=600_000,lastClose=false){return useSessionQuoteReading(symbols,interval,lastClose).quotes;}
export const useQuoteReadings=useSessionQuoteReading;
