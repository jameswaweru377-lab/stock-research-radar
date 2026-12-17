"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {TerminalDropdown} from "./terminal-dropdown";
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
       if(Number.isFinite(data.rate)&&data.rate>0&&typeof data.updatedAt==="string") setRate(data.stale===true?null:data);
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
const short=new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:2});
export function CurrencyAmount({value,unit="USD",compact=false}:{value:number;unit?:string;compact?:boolean}){
 const {format,currency,rate}=useCurrency();
 if(!Number.isFinite(value)) return <>Unavailable</>;
 if(unit==="USD"&&compact&&(currency==="USD"||rate)) return <>{value<0?"−":""}{currency==="USD"?"$":"KSh "}{short.format(Math.abs(currency==="USD"?value:value*rate!.rate))}</>;
 if(unit==="USD") return <>{format(value)}</>;
 if(unit==="KES") return <>{currency==="KES"?kes.format(value):rate?format(value/rate.rate):"USD unavailable"}</>;
 return <>{new Intl.NumberFormat("en-US",{maximumFractionDigits:2}).format(value)} {unit}</>;
}
export function useCurrency(){return useContext(Context);}
function Flag({currency}:{currency:Currency}){
 return currency==="KES"?<svg width="21" height="14" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" fill="#fff"/><path d="M0 0h30v6H0z" fill="#111"/><path d="M0 7h30v6H0z" fill="#b00"/><path d="M0 14h30v6H0z" fill="#060"/><path d="M10 3l10 14M20 3L10 17" stroke="#fff" strokeWidth=".7"/><ellipse cx="15" cy="10" rx="3.2" ry="7" fill="#b00" stroke="#111" strokeWidth=".6"/><path d="M15 4v12" stroke="#fff" strokeWidth=".7"/></svg>:<svg width="21" height="14" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" fill="#fff"/>{Array.from({length:7},(_,i)=><rect key={i} y={i*40/13} width="30" height={20/13} fill="#b22234"/>)}<rect width="13" height={20*7/13} fill="#3c3b6e"/>{Array.from({length:50},(_,i)=>{const row=Math.floor(i/6);return <circle key={i} cx={1+(i%6)*2.15} cy={.8+row*1.13} r=".36" fill="#fff"/>})}</svg>;
}
const currencyOptions=[{value:"USD",label:"USD — US dollar",icon:<Flag currency="USD"/>},{value:"KES",label:"KES — Kenyan shilling",icon:<Flag currency="KES"/>}] as const;
export function CurrencySelector({segmented=false}:{segmented?:boolean}={}){
 const {currency,select,rate}=useCurrency();
 if(segmented){const other:Currency=currency==="USD"?"KES":"USD";return <button type="button" className="d-currency" aria-label={"Prices in "+currency+". Show "+other} title={rate?"1 USD = "+rate.rate+" KES · "+rate.updatedAt:"Exchange rate unavailable"} onClick={()=>select(other)}><Flag currency={currency}/>{currency}</button>;}
 return <TerminalDropdown label="Display currency" value={currency} options={currencyOptions} onChange={select} title={rate?"1 USD = "+rate.rate+" KES · "+rate.updatedAt:"Exchange rate unavailable"}><Flag currency={currency}/>{currency}</TerminalDropdown>;
}
