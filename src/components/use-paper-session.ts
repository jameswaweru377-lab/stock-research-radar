"use client";
import {useEffect,useMemo,useState,useSyncExternalStore} from "react";
import type {Portfolio} from "../lib/paper-portfolio";
import type {SessionQuote} from "../lib/market/session-quote";
import {appendPaperObservation,paperDisplayValue,paperSessionStorageKey,paperSessionSymbols,readPaperSession,valuePaperSession} from "../lib/market/paper-session";
const changed="radar:paper-session";
const stored=()=>{try{return window.localStorage.getItem(paperSessionStorageKey);}catch{return null;}};
function subscribe(listener:()=>void){
 window.addEventListener("storage",listener);window.addEventListener(changed,listener);
 return ()=>{window.removeEventListener("storage",listener);window.removeEventListener(changed,listener);};
}
const server=()=>null;
/** Maintain the New York date for opening holdings without requesting market data. */
export function usePaperQuoteSymbols(portfolio:Portfolio|null){
 const [clock,setClock]=useState(()=>Date.now());
 useEffect(()=>{const update=()=>setClock(Date.now());const timer=window.setInterval(update,60_000);document.addEventListener("visibilitychange",update);return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",update);};},[]);
 return useMemo(()=>portfolio?paperSessionSymbols(portfolio,new Date(clock)):[],[portfolio,clock]);
}
export function usePaperMarket(portfolio:Portfolio|null,quotes:Record<string,SessionQuote>,checkedAt:number){
 const raw=useSyncExternalStore(subscribe,stored,server);
 const value=useMemo(()=>portfolio?valuePaperSession(portfolio,quotes,new Date(checkedAt)):null,[portfolio,quotes,checkedAt]);
 const history=useMemo(()=>portfolio&&checkedAt>0?readPaperSession(raw,portfolio,new Date(checkedAt)):null,[raw,portfolio,checkedAt]);
 const next=useMemo(()=>portfolio&&value?appendPaperObservation(history,portfolio,value,new Date(checkedAt)):history,[history,portfolio,value,checkedAt]);
 useEffect(()=>{
   if(!portfolio||!value||!next||checkedAt<=0)return;
   try{
     const current=stored(),merged=appendPaperObservation(readPaperSession(current,portfolio,new Date()),portfolio,value,new Date(checkedAt));
     if(!merged)return;
     const serialized=JSON.stringify(merged);
     if(serialized!==current){window.localStorage.setItem(paperSessionStorageKey,serialized);window.dispatchEvent(new Event(changed));}
   }catch{/* Live estimates remain available if browser storage fails. */}
 },[portfolio,value,next,checkedAt]);
 const display=value?paperDisplayValue(value,next,portfolio!.events.length):null;
 const points=next?.observations.map(x=>({date:x.at,value:x.equityCents/100}))??[];
 return {value,display,points};
}
export type PaperMarketReading=ReturnType<typeof usePaperMarket>;
