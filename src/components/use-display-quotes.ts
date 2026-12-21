"use client";
import { useEffect, useState } from "react";
import type { DisplayQuote } from "../lib/market/display-quote";
import { lastCompletedSipSession } from "../lib/studio/market-session";

type Company={name:string;sector:string|null};
const cache = new Map<string, {day:string|null; quotes:Record<string,DisplayQuote>; companies:Record<string,Company>}>();
/** One bounded request for visible symbols on each completed-session change.
 * Reuse the successful batch across mounts and keep missing observations null. */
export function useDisplayQuoteReading(symbols: readonly string[], seed?:DisplayQuote|null) {
  const key = [...new Set(symbols)].filter(s=>/^[A-Z][A-Z0-9.-]{0,14}$/.test(s)).slice(0,30).sort().join(",");
  const [state,setState] = useState<{key:string;quotes:Record<string,DisplayQuote>;companies:Record<string,Company>;status:"ready"|"loading"|"unavailable"}>({key:"",quotes:{},companies:{},status:"loading"});
  useEffect(()=>{
    if(!key) return;
    const controller = new AbortController();
    let pending = false, last = 0;
    async function refresh() {
      if(pending || controller.signal.aborted || document.visibilityState !== "visible") return;
      const day = lastCompletedSipSession(new Date());
      // The server has already read this exact snapshot quote. Reuse it for
      // the completed session, then recheck only when that session changes.
      if(seed?.symbol===key&&seed.date===day){setState({key,quotes:{[key]:seed},companies:{},status:"ready"});return;}
      const stored = cache.get(key);
      if(stored?.day === day && stored){setState({key,quotes:stored.quotes,companies:stored.companies,status:"ready"});return;}
      if(Date.now()-last < 60_000)return;
      last=Date.now();pending=true;
      setState(old=>({key,quotes:old.key===key?old.quotes:{},companies:old.key===key?old.companies:{},status:"loading"}));
      try {
        const response = await fetch("/api/market/display-quotes?symbols="+encodeURIComponent(key),{signal:controller.signal,cache:"no-store"});
        const data = await response.json();
        if(response.ok && data.status==="ok" && data.quotes && !controller.signal.aborted){
          const companies:Record<string,Company>=data.companies??{};
          if(Object.keys(data.quotes).length&&Object.values(data.quotes as Record<string,DisplayQuote>).every(q=>q.date===day)){if(cache.size>=16)cache.clear();cache.set(key,{day,quotes:data.quotes,companies});}
          setState({key,quotes:data.quotes,companies,status:"ready"});
        } else if(!controller.signal.aborted) setState(old=>({...old,status:"unavailable"}));
      } catch {if(!controller.signal.aborted)setState(old=>({...old,status:"unavailable"}));} finally {pending=false;}
    }
    void refresh();
    const timer=window.setInterval(()=>void refresh(),60_000);
    document.addEventListener("visibilitychange",refresh);
    return()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};
  },[key,seed]);
  const quotes=state.key===key?state.quotes:seed?.symbol===key?{[key]:seed}:{};
  return {quotes,companies:state.key===key?state.companies:{},status:!key||seed?.symbol===key?"ready":state.key===key?state.status:"loading"} as const;
}

export function useDisplayQuotes(symbols:readonly string[],seed?:DisplayQuote|null){return useDisplayQuoteReading(symbols,seed).quotes;}
