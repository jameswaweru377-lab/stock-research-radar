"use client";
import {useEffect,useState} from "react";
import {sharedFetch} from "../lib/shared-fetch";
import {STRONG_LIVE_REFRESH_MS,type StrongLiveReading} from "../lib/market/strong-live-moves";
import {marketSessionOpen,marketSessionDate} from "../lib/studio/market-session";

export function useStrongSessionMoves(session:string|null){
 const [state,setState]=useState<{session:string;reading:StrongLiveReading|null;checkedAt:number}|null>(null);
 useEffect(()=>{
  if(!session)return;
  const controller=new AbortController();
  let pending=false,last=0;
  async function refresh(){
   const now=new Date();
   if(document.visibilityState!=="visible"||pending||!marketSessionOpen(now)||marketSessionDate(now)!==session||now.valueOf()-last<STRONG_LIVE_REFRESH_MS)return;
   pending=true;last=now.valueOf();
   try{
    const response=await sharedFetch("/api/market/strong-session-moves",{cache:"no-store",signal:controller.signal});
    const data=response.ok?await response.json() as {status?:string;reading?:StrongLiveReading}:null;
    if(!controller.signal.aborted)setState({session:session!,reading:data?.status==="ok"?data.reading??null:null,checkedAt:Date.now()});
   }catch{if(!controller.signal.aborted)setState({session:session!,reading:null,checkedAt:Date.now()});}
   finally{pending=false;}
  }
  void refresh();
  const timer=window.setInterval(refresh,STRONG_LIVE_REFRESH_MS);
  document.addEventListener("visibilitychange",refresh);
  return ()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};
 },[session]);
 return state?.session===session?state:null;
}
