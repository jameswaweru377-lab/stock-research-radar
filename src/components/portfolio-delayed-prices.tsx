"use client";
import {useEffect,useState} from "react";
import {canRefreshPortfolioQuotes,decodePortfolioBusinessGroups,holdingQuoteSymbols,portfolioCloseRefreshMs,portfolioQuoteRefreshMs,retainPortfolioSessionMoves,type DelayedPortfolioMark,type PortfolioCompletedChange,type PortfolioSessionMoves} from "@/lib/portfolio-delayed";
import {decodePortfolioMarks,holdingQuoteRowsKey,retainPortfolioRowQuotes,type PortfolioRowQuotes} from "@/lib/portfolio-row-quotes";
import type {BusinessKind} from "@/lib/business-color";
import type {Holding} from "@/lib/personal-holdings";
export type PortfolioDelayedReading={key:string;now:number;phase:"waiting"|"closed"|"unavailable"|"ok";marks:Record<string,DelayedPortfolioMark>;recognized:string[];businessGroups?:Record<string,BusinessKind>;completed?:PortfolioCompletedChange;sessionMoves?:PortfolioSessionMoves;rowQuotes?:PortfolioRowQuotes};
const initial:PortfolioDelayedReading={key:"",now:0,phase:"waiting",marks:{},recognized:[]};
export function usePortfolioDelayedReading(rows:readonly Holding[]) {
  const key=holdingQuoteSymbols(rows.map(r=>r.label)).join(",");
  const rowsKey=holdingQuoteRowsKey(rows);
  const [reading,setReading]=useState(initial);
  useEffect(()=>{
    if (!key) return;
    const controller=new AbortController();
    let inProgress=false, next=0, previousLive:boolean|undefined;
    let sessionMoves:PortfolioSessionMoves|undefined, rowQuotes:PortfolioRowQuotes|undefined;
    function retain(marks:Record<string,DelayedPortfolioMark>,now:number) {
      sessionMoves=retainPortfolioSessionMoves(sessionMoves,key,marks,now);
      rowQuotes=retainPortfolioRowQuotes(rowQuotes,rowsKey,key,marks,now);
      return {sessionMoves,rowQuotes};
    }
    function unavailable(now:number, phase:"closed"|"unavailable") {
      const retained=retain({},now);
      setReading(prior=>({key,now,phase,marks:{},recognized:[],businessGroups:prior.key===key?prior.businessGroups:undefined,completed:prior.key===key?prior.completed:undefined,...retained}));
    }
    async function tick() {
      if (controller.signal.aborted || document.visibilityState!=="visible") return;
      const now=Date.now();
      const live=canRefreshPortfolioQuotes(now);
      // Age existing readings on the existing clock even if the network stalls or is backed off.
      const retained=retain({},now);
      setReading(prior=>prior.key===key ? {...prior,now,...retained} : {...initial,key,now});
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
        const result=await res.json() as Pick<PortfolioDelayedReading,"recognized"|"completed"> & {status:string;marks?:unknown;businessGroups?:unknown};
        if (controller.signal.aborted) return;
        const received=Date.now();
        if (result?.status==="closed") {unavailable(received,"closed");return;}
        const marks=decodePortfolioMarks(result?.marks,key);
        if (result?.status!=="ok" || !Array.isArray(result.recognized) || !marks) throw new Error("Delayed quotes unavailable");
        const businessGroups=decodePortfolioBusinessGroups(result.businessGroups,key),retained=retain(marks,received);
        setReading(prior=>({key,now:received,phase:"ok",marks,recognized:result.recognized,businessGroups:businessGroups??(prior.key===key?prior.businessGroups:undefined),completed:result.completed,...retained}));
      } catch {
        if (!controller.signal.aborted) unavailable(Date.now(),"unavailable");
      } finally {inProgress=false;}
    }
    void tick();
    const timer=window.setInterval(tick,portfolioQuoteRefreshMs);
    document.addEventListener("visibilitychange",tick);
    return ()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",tick);};
  },[key,rowsKey]);

  if(reading.key!==key)return {result:initial,key};
  return {result:reading.rowQuotes&&reading.rowQuotes.key!==rowsKey ? {...reading,rowQuotes:undefined} : reading,key};
}
