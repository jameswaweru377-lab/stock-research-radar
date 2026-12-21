"use client";
import {useEffect,useState} from "react";
import {canRefreshPortfolioQuotes,holdingQuoteSymbols,portfolioCloseRefreshMs,portfolioQuoteRefreshMs,type DelayedPortfolioMark,type PortfolioCompletedChange} from "@/lib/portfolio-delayed";
import type {Holding} from "@/lib/personal-holdings";
export type PortfolioDelayedReading={key:string;now:number;phase:"waiting"|"closed"|"unavailable"|"ok";marks:Record<string,DelayedPortfolioMark>;recognized:string[];completed?:PortfolioCompletedChange};
const initial:PortfolioDelayedReading={key:"",now:0,phase:"waiting",marks:{},recognized:[]};
export function usePortfolioDelayedReading(rows:readonly Holding[]) {
  const key=holdingQuoteSymbols(rows.map(r=>r.label)).join(",");
  const [reading,setReading]=useState(initial);
  useEffect(()=>{
    if (!key) return;
    const controller=new AbortController();
    let inProgress=false, next=0, previousLive:boolean|undefined;
    async function tick() {
      if (controller.signal.aborted || document.visibilityState!=="visible") return;
      const now=Date.now();
      const live=canRefreshPortfolioQuotes(now);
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
        if (result.status==="closed") {setReading({key,now,phase:"closed",marks:{},recognized:[]});return;}
        if (result.status!=="ok" || !Array.isArray(result.recognized) || !result.marks) throw new Error("Delayed quotes unavailable");
        setReading({key,now:Date.now(),phase:"ok",marks:result.marks,recognized:result.recognized,completed:result.completed});
      } catch {
        if (!controller.signal.aborted) setReading(prior=>({key,now:Date.now(),phase:"unavailable",marks:{},recognized:[],completed:prior.key===key?prior.completed:undefined}));
      } finally {inProgress=false;}
    }
    void tick();
    const timer=window.setInterval(tick,portfolioQuoteRefreshMs);
    document.addEventListener("visibilitychange",tick);
    return ()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",tick);};
  },[key]);

  return {result:reading.key===key ? reading : initial,key};
}
