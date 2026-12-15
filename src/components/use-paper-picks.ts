"use client";
import {useCallback,useMemo,useSyncExternalStore} from "react";
import {paperPicksKey,parsePicks,type Pick} from "../lib/paper-picks";
const changed="radar:paper-picks";
const stored=()=>{try{return window.localStorage.getItem(paperPicksKey);}catch{return null;}};
function subscribe(listener:()=>void){
 window.addEventListener("storage",listener);window.addEventListener(changed,listener);
 return ()=>{window.removeEventListener("storage",listener);window.removeEventListener(changed,listener);};
}
/** Paper picks live only in this browser. If storage is blocked, nothing is saved. */
export function usePaperPicks(){
 const raw=useSyncExternalStore(subscribe,stored,()=>null);
 const picks=useMemo(()=>parsePicks(raw),[raw]);
 const update=useCallback((change:(current:Pick[])=>Pick[])=>{
  try{
   const before=window.localStorage.getItem(paperPicksKey),next=JSON.stringify(change(parsePicks(before)));
   if(next!==before){window.localStorage.setItem(paperPicksKey,next);window.dispatchEvent(new Event(changed));}
  }catch{/* storage blocked: picks are not saved */}
 },[]);
 return {picks,update};
}
