"use client";
import {appendInvestmentObservation,investmentSessionHoldingsKey,investmentSessionReading,parseInvestmentSession} from "../lib/market/investment-session";
import {marketSessionOpen} from "../lib/studio/market-session";
import {useEffect,useState} from "react";
import type {ActualInvestment} from "../lib/actual-investment";
import type {AlpacaQuote} from "../lib/market/alpaca";
export function useActualInvestment(trackSession = false){
  const [data,setData] = useState<ActualInvestment|null>(null);
  const [message,setMessage] = useState("Checking private connection…");
  const [revision,setRevision] = useState(0);
  const [quotes,setQuotes] = useState<Record<string,AlpacaQuote>>({});
  const [priceTime,setPriceTime] = useState<string|null>(null);
  const [session,setSession] = useState<ReturnType<typeof appendInvestmentObservation>|null>(null);
  const [sessionClock,setSessionClock] = useState(0);
  const [sessionLoadedKey,setSessionLoadedKey] = useState("");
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
  const ready = Boolean(data);
  const holdingsKey = trackSession && data ? investmentSessionHoldingsKey(data.holdings) : "";
  const tickerKey = JSON.stringify([...new Set((data?.holdings??[]).map(row=>typeof row.ticker==="string"?row.ticker.trim().toUpperCase():"").filter(t=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(t)))].sort());
  useEffect(()=>{
    if(!trackSession || !holdingsKey){setSession(null);setSessionLoadedKey("");return;}
    const storageKey="radar:investment-session:v1:"+encodeURIComponent(holdingsKey);
    let restored=null;
    try{restored=parseInvestmentSession(window.localStorage.getItem(storageKey),holdingsKey,new Date());}catch{}
    setSession(restored);
    setSessionLoadedKey(holdingsKey);
  },[trackSession,holdingsKey]);
  useEffect(()=>{
    if(!trackSession || !holdingsKey || sessionLoadedKey!==holdingsKey || !session || session.holdingsKey!==holdingsKey)return;
    try{window.localStorage.setItem("radar:investment-session:v1:"+encodeURIComponent(holdingsKey),JSON.stringify(session));}catch{}
  },[trackSession,holdingsKey,sessionLoadedKey,session]);
  useEffect(()=>{
    if(!ready || (trackSession && (!holdingsKey || sessionLoadedKey!==holdingsKey))) return;
    const controller=new AbortController();
    let pending=false;
    async function refresh(){
      if(pending || document.hidden) return;
      if(holdingsKey) setSessionClock(Date.now());
      pending=true;
      try {
        const response=await fetch("/api/account",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"investment-quotes",symbols:JSON.parse(tickerKey)}),cache:"no-store",credentials:"same-origin",signal:controller.signal});
        const value=await response.json();
        if(!response.ok || !value.quotes || typeof value.retrievedAt!=="string"){
          if(!controller.signal.aborted && (response.status===401 || response.status===403)){
            setData(null);
            setSession(null);
          }
          throw new Error("Independent market data unavailable.");
        }
        if(!controller.signal.aborted){
          setQuotes(value.quotes);setPriceTime(value.retrievedAt);setPriceMessage("");
          if(holdingsKey){
            setSession(previous=>appendInvestmentObservation(previous,holdingsKey,value.quotes,new Date(value.retrievedAt)));
          }
        }
      }catch{
        if(!controller.signal.aborted){setQuotes({});setPriceTime(null);setPriceMessage("Independent market prices unavailable.");}
      }finally{pending=false;}
    }
    void refresh();
    const autoRefresh=()=>{
      if(document.hidden) return;
      const now = new Date();
      if(holdingsKey) setSessionClock(now.valueOf());
      if(marketSessionOpen(now)) void refresh();
    };
    const interval=window.setInterval(autoRefresh,60_000);
    document.addEventListener("visibilitychange",autoRefresh);
    return ()=>{controller.abort();clearInterval(interval);document.removeEventListener("visibilitychange",autoRefresh);};
  },[ready,revision,tickerKey,holdingsKey,trackSession,sessionLoadedKey]);
  function refresh(){setData(null);setQuotes({});setPriceTime(null);setMessage("Checking private connection…");setRevision(n=>n+1);}
  const sessionReading = investmentSessionReading(session, holdingsKey, new Date(sessionClock));
  return {data,message,quotes,priceTime,priceMessage,refresh,sessionReading};
}
