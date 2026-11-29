"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
type Currency = "USD" | "KES";
type Rate = { rate: number; updatedAt: string };
const usd = new Intl.NumberFormat("en-US", {style:"currency",currency:"USD"});
const kes = new Intl.NumberFormat("en-KE", {style:"currency",currency:"KES"});
const Context = createContext({currency:"USD" as Currency, select: (value:Currency) => {void value;}, rate:null as Rate|null, format:(value:number)=>usd.format(value)});
export function CurrencyProvider({children}:{children:ReactNode}) {
 const [currency,setCurrency]=useState<Currency>("USD");
 const [rate,setRate]=useState<Rate|null>(null);
 useEffect(()=>{
   let mounted=true;
   queueMicrotask(()=>{if(!mounted)return;try { if(localStorage.getItem("radar.currency")==="KES") setCurrency("KES"); } catch {}});
   const controller=new AbortController();
   async function refresh(){
     try {
       const response=await fetch("/api/exchange-rate",{signal:controller.signal});
       if(!response.ok) return;
       const data=await response.json();
       if(Number.isFinite(data.rate)&&data.rate>0&&typeof data.updatedAt==="string") setRate(data);
     } catch {}
   }
   void refresh();
   const timer=setInterval(refresh,300000);
   return ()=>{mounted=false;controller.abort();clearInterval(timer);};
 },[]);
 function select(value:Currency){setCurrency(value);try{localStorage.setItem("radar.currency",value);}catch{}}
 function format(value:number){return !Number.isFinite(value)?"Unavailable":currency==="USD"?usd.format(value):rate?kes.format(value*rate.rate):"KES unavailable";}
 return <Context.Provider value={{currency,select,rate,format}}>{children}</Context.Provider>;
}
export function CurrencyAmount({value,unit="USD"}:{value:number;unit?:string}){
 const {format,currency,rate}=useCurrency();
 if(!Number.isFinite(value)) return <>Unavailable</>;
 if(unit==="USD") return <>{format(value)}</>;
 if(unit==="KES") return <>{currency==="KES"?kes.format(value):rate?format(value/rate.rate):"USD unavailable"}</>;
 return <>{new Intl.NumberFormat("en-US",{maximumFractionDigits:2}).format(value)} {unit}</>;
}
export function useCurrency(){return useContext(Context);}
export function CurrencySelector(){
 const {currency,select,rate}=useCurrency();
 return <select aria-label="Display currency" className="control" value={currency} onChange={e=>select(e.target.value==="KES"?"KES":"USD")} title={rate?"1 USD = "+rate.rate+" KES · "+rate.updatedAt:"Exchange rate unavailable"}><option value="USD">USD</option><option value="KES">KES</option></select>;
}
