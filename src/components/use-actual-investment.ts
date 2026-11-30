"use client";
import {appendInvestmentObservation,investmentSessionHoldingsKey,investmentSessionReading,parseInvestmentSession} from "../lib/market/investment-session";
import {marketSessionOpen} from "../lib/studio/market-session";
import {useCallback,useEffect,useMemo,useState,useSyncExternalStore} from "react";
import type {ActualInvestment} from "../lib/actual-investment";
import type {AlpacaQuote} from "../lib/market/alpaca";

const noSessionSnapshot=()=>null;
export function useActualInvestment(trackSession = false){
  const [data,setData] = useState<ActualInvestment|null>(null);
  const [message,setMessage] = useState("Checking private connection…");
  const [revision,setRevision] = useState(0);
  const [quotes,setQuotes] = useState<Record<string,AlpacaQuote>>({});
  const [priceTime,setPriceTime] = useState<string|null>(null);
  const [sessionClock,setSessionClock] = useState(0);
  const [priceMessage,setPriceMessage] = useState("Waiting for independent prices.");

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if(pending || document.hidden) return;
      pending=true;
      try {
        const response=await fetch("/api/account?view=investment",{cache:"no-store",credentials:"same-origin",signal:controller.signal});
        const value=await response.json();
        if(!response.ok) throw new Error(typeof value.error==="string"?value.error:"Connection unavailable.");
        if(!controller.signal.aborted){setData(value);setMessage("");}
      } catch(error) {
        if(!controller.signal.aborted){setData(null);setMessage(error instanceof Error?error.message:"Connection unavailable.");}
      } finally {pending=false;}
    }
    void refresh();
    const autoRefresh=()=>{if(marketSessionOpen(new Date()))void refresh();};
    const interval=window.setInterval(autoRefresh,300_000);
    document.addEventListener("visibilitychange",autoRefresh);
    return ()=>{controller.abort();clearInterval(interval);document.removeEventListener("visibilitychange",autoRefresh);};
  },[revision]);

  const ready=Boolean(data);
  const holdingsKey=trackSession&&data?investmentSessionHoldingsKey(data.holdings):"";
  const tickerKey=JSON.stringify([...new Set((data?.holdings??[]).map(row=>typeof row.ticker==="string"?row.ticker.trim().toUpperCase():"").filter(t=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(t)))].sort());
  const sessionStorageKey=trackSession&&holdingsKey?"radar:investment-session:v1:"+encodeURIComponent(holdingsKey):null;
  const subscribeSession=useCallback((notify:()=>void)=>{
    if(!sessionStorageKey)return ()=>{};
    window.addEventListener("storage",notify);
    window.addEventListener("radar:investment-session",notify);
    return ()=>{window.removeEventListener("storage",notify);window.removeEventListener("radar:investment-session",notify);};
  },[sessionStorageKey]);
  const readSessionSnapshot=useCallback(()=>{
    if(!sessionStorageKey)return null;
    try{return window.localStorage.getItem(sessionStorageKey);}catch{return null;}
  },[sessionStorageKey]);
  const rawSession=useSyncExternalStore(subscribeSession,readSessionSnapshot,noSessionSnapshot);
  const session=useMemo(()=>parseInvestmentSession(rawSession,holdingsKey,new Date()),[rawSession,holdingsKey]);

  useEffect(()=>{
    if(!ready)return;
    const controller=new AbortController();
    let pending=false;
    async function refresh(){
      if(pending || document.hidden)return;
      if(holdingsKey)setSessionClock(Date.now());
      pending=true;
      try{
        const response=await fetch("/api/account",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"investment-quotes",symbols:JSON.parse(tickerKey)}),cache:"no-store",credentials:"same-origin",signal:controller.signal});
        const value=await response.json();
        if(!response.ok||!value.quotes||typeof value.retrievedAt!=="string"){
          if(!controller.signal.aborted&&(response.status===401||response.status===403))setData(null);
          throw new Error("Independent market data unavailable.");
        }
        if(!controller.signal.aborted){
          setQuotes(value.quotes);setPriceTime(value.retrievedAt);setPriceMessage("");
          if(holdingsKey){
            const checkedAt=new Date(value.retrievedAt);
            let previous:ReturnType<typeof parseInvestmentSession>=null;
            try{previous=parseInvestmentSession(window.localStorage.getItem(sessionStorageKey!),holdingsKey,checkedAt);}catch{}
            const next=appendInvestmentObservation(previous,holdingsKey,value.quotes,checkedAt);
            try{window.localStorage.setItem(sessionStorageKey!,JSON.stringify(next));window.dispatchEvent(new Event("radar:investment-session"));}catch{}
          }
        }
      }catch{
        if(!controller.signal.aborted){setQuotes({});setPriceTime(null);setPriceMessage("Independent market prices unavailable.");}
      }finally{pending=false;}
    }
    void refresh();
    const autoRefresh=()=>{
      if(document.hidden)return;
      const now=new Date();
      if(holdingsKey)setSessionClock(now.valueOf());
      if(marketSessionOpen(now))void refresh();
    };
    const interval=window.setInterval(autoRefresh,60_000);
    document.addEventListener("visibilitychange",autoRefresh);
    return ()=>{controller.abort();clearInterval(interval);document.removeEventListener("visibilitychange",autoRefresh);};
  },[ready,revision,tickerKey,holdingsKey,trackSession,sessionStorageKey]);

  function refresh(){setData(null);setQuotes({});setPriceTime(null);setMessage("Checking private connection…");setRevision(n=>n+1);}
  const sessionReading=investmentSessionReading(session,holdingsKey,new Date(sessionClock));
  return {data,message,quotes,priceTime,priceMessage,refresh,sessionReading};
}
