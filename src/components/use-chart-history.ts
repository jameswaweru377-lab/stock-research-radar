"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {ChartBar} from "../lib/market/chart-intervals";
import {chartHistoryMemoryLimit,historyPageBounds,mergeHistoryBars,validHistoryInterval,type ChartHistoryPage} from "../lib/market/chart-history-page";

type State={key:string;bars:ChartBar[];next:string|null;started:boolean;loading:boolean;error:string|null};
const blank=(key:string):State=>({key,bars:[],next:null,started:false,loading:false,error:null});
/** Only a user pan near the history edge requests a page; no automatic
 * background pagination and no snapshot requests. Current observations win
 * overlaps, and a change of symbol/timeframe/adjustment cancels the old page. */
export function useChartHistory(symbol:string,interval:string,adjustment:string,current:ChartBar[],enabled:boolean){
 const key=symbol+":"+interval+":"+adjustment;
 const [stored,setStored]=useState<State>(()=>blank(key));
 const state=stored.key===key?stored:blank(key);
 const request=useRef<{key:string;controller:AbortController}|null>(null),cooldown=useRef(0);
 const available=enabled&&validHistoryInterval(symbol,interval);
 const bars=useMemo(()=>mergeHistoryBars(state.bars,current),[state.bars,current]);
 const before=state.started?state.next:bars[0]?.timestamp??null;
 const canLoad=available&&before!==null&&Boolean(historyPageBounds(symbol,interval,before))&&bars.length<chartHistoryMemoryLimit;
 useEffect(()=>()=>{if(request.current?.key===key){request.current.controller.abort();request.current=null;}cooldown.current=0;},[key]);
 const loadOlder=useCallback(async()=>{
  if(!canLoad||!before||request.current||Date.now()<cooldown.current||document.visibilityState!=="visible")return;
  const controller=new AbortController();
  request.current={key,controller};setStored(old=>({...old.key===key?old:blank(key),loading:true,error:null}));
  try{
   const res=await fetch("/api/market/chart-history?"+new URLSearchParams({symbol,interval,adjustment,before}),{signal:controller.signal,cache:"no-store"});
   if(!res.ok){if(res.status===429)cooldown.current=Date.now()+60_000;throw Error(res.status===429?"History rate limit reached. Try again in one minute.":"Older history unavailable. Pan again to retry.");}
   const page=await res.json() as ChartHistoryPage;
   if(page.status!=="ok"||!Array.isArray(page.bars)||page.bars.length>500||page.nextBefore!==null&&!(Date.parse(page.nextBefore)<Date.parse(before)))throw Error("Invalid history page.");
   if(controller.signal.aborted)return;
   cooldown.current=Date.now()+500;
   setStored(old=>{
    const base=old.key===key?old:blank(key);
    const earlier=mergeHistoryBars(base.bars,page.bars.filter(b=>Date.parse(b.timestamp)<Date.parse(before)));
    // Retain the current window at pagination time so a rolling provider
    // window does not leave a hole at the page boundary. Live bars still win.
    const merged=mergeHistoryBars(earlier,current);
    return {key,bars:merged.slice(-chartHistoryMemoryLimit),next:page.nextBefore,started:true,loading:false,error:null};
   });
  }catch(error){
   if(!controller.signal.aborted){cooldown.current=Math.max(cooldown.current,Date.now()+2000);setStored(old=>({...old.key===key?old:blank(key),loading:false,error:error instanceof Error?error.message:"Older history unavailable."}));}
  }finally{if(request.current?.controller===controller)request.current=null;}
 },[canLoad,before,key,symbol,interval,adjustment,current]);
 return {bars:available?bars:current,canLoad,loadOlder,loading:state.loading,error:state.error,exhausted:available&&state.started&&!state.next,limit:bars.length>=chartHistoryMemoryLimit};
}
