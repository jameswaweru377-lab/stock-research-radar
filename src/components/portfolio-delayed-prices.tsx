"use client";
import {useEffect,useState} from "react";
import {canRefreshPortfolioQuotes,holdingQuoteSymbols,portfolioCloseRefreshMs,portfolioQuoteRefreshMs,retainPortfolioSessionMoves,type DelayedPortfolioMark,type PortfolioCompletedChange,type PortfolioSessionMoves} from "@/lib/portfolio-delayed";
import type {Holding} from "@/lib/personal-holdings";
export type PortfolioDelayedReading={key:string;now:number;phase:"waiting"|"closed"|"unavailable"|"ok";marks:Record<string,DelayedPortfolioMark>;recognized:string[];completed?:PortfolioCompletedChange;sessionMoves?:PortfolioSessionMoves};
const initial:PortfolioDelayedReading={key:"",now:0,phase:"waiting",marks:{},recognized:[]};
export function usePortfolioDelayedReading(rows:readonly Holding[]) {
  const key=holdingQuoteSymbols(rows.map(r=>r.label)).join(",");
  const [reading,setReading]=useState(initial);
  useEffect(()=>{
    if (!key) return;
    const controller=new AbortController();
    let inProgress=false, next=0, previousLive:boolean|undefined;
    let sessionMoves:PortfolioSessionMoves|undefined;
    async function tick() {
      if (controller.signal.aborted || document.visibilityState!=="visible") return;
      const now=Date.now();
      const live=canRefreshPortfolioQuotes(now);
      // Age existing readings on the existing clock even if the network stalls or is backed off.
      const retained=retainPortfolioSessionMoves(sessionMoves,key,{},now);
      sessionMoves=retained;
      setReading(prior=>prior.key===key ? {...prior,now,sessionMoves:retained} : {...initial,key,now});
      if (inProgress || (live===previousLive && now<next)) return;
      previousLive=live;
      next=now+(live?portfolioQuoteRefreshMs:portfolioCloseRefreshMs);
      inProgress=true;
      try {
        const res=await fetch("/api/market/portfolio-delayed",{
          method:"POST",cache:"no-store",signal:controller.signal,
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({symbols:key.split(",")}),
        });
        if (!res.ok) {
          next=now+(live?3*portfolioQuoteRefreshMs:portfolioCloseRefreshMs);
          throw new Error("Delayed quotes unavailable");
        }
        const result=await res.json() as Pick<PortfolioDelayedReading,"marks"|"recognized"|"completed"> & {status:string};
        if (controller.signal.aborted) return;
        const received=Date.now();
        if (result.status==="closed") {
          const retained=retainPortfolioSessionMoves(sessionMoves,key,{},received);
          sessionMoves=retained;
          setReading(prior=>({key,now:received,phase:"closed",marks:{},recognized:[],completed:prior.key===key?prior.completed:undefined,sessionMoves:retained}));
          return;
        }
        if (result.status!=="ok" || !Array.isArray(result.recognized) || !result.marks) throw new Error("Delayed quotes unavailable");
        const retained=retainPortfolioSessionMoves(sessionMoves,key,result.marks,received);
        sessionMoves=retained;
        setReading({key,now:received,phase:"ok",marks:result.marks,recognized:result.recognized,completed:result.completed,sessionMoves:retained});
      } catch {
        if (!controller.signal.aborted) {
          const received=Date.now();
          const retained=retainPortfolioSessionMoves(sessionMoves,key,{},received);
          sessionMoves=retained;
          setReading(prior=>({key,now:received,phase:"unavailable",marks:{},recognized:[],completed:prior.key===key?prior.completed:undefined,sessionMoves:retained}));
        }
      } finally {inProgress=false;}
    }
    void tick();
    const timer=window.setInterval(tick,portfolioQuoteRefreshMs);
    document.addEventListener("visibilitychange",tick);
    return ()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",tick);};
  },[key]);

  return {result:reading.key===key ? reading : initial,key};
}
