"use client";

import {createContext,useContext,useState,useSyncExternalStore,type ReactNode} from "react";
import {useCurrency} from "./currency";
import {formatHoldingMoney,type DisplayCurrency} from "@/lib/portfolio-visuals";

type PortfolioCurrency={currency:DisplayCurrency;select:(next:DisplayCurrency)=>void;rate:ReturnType<typeof useCurrency>["rate"];money:(cents:number,signed?:boolean)=>string};
const CurrencyContext=createContext<PortfolioCurrency|null>(null);
const subscribe=(fn:()=>void)=>{window.addEventListener("storage",fn);return()=>window.removeEventListener("storage",fn);};

export function PortfolioCurrencyProvider({scope,children}:{scope:string;children:ReactNode}) {
  const key="radar:personal-holdings:currency:"+scope;
  const {rate}=useCurrency(); // Only the sourced exchange rate is shared, never the selection.
  const stored=useSyncExternalStore<DisplayCurrency>(subscribe,()=>{
    try{return window.localStorage.getItem(key)==="USD"?"USD":"KES";}catch{return "KES";}
  },()=>"KES");
  const [overridden,setOverridden]=useState<DisplayCurrency|null>(null);
  const currency=overridden??stored;
  function select(next:DisplayCurrency) {
    setOverridden(next);
    try {window.localStorage.setItem(key,next);} catch { /* Still works for this visit. */ }
  }
  return <CurrencyContext.Provider value={{currency,select,rate,money:(cents,signed)=>formatHoldingMoney(cents,currency,rate?.rate??null,signed)}}>{children}</CurrencyContext.Provider>;
}

export function usePortfolioCurrency() {
  const ctx=useContext(CurrencyContext);
  if(!ctx) throw new Error("My Holdings currency is not available outside its provider.");
  return ctx;
}
