"use client";
import {useEffect,useRef,useState} from "react";
import {formingMinute,type FormingQuote,type FormingTrade,type FormingMinute} from "../lib/market/forming-minute";
import type {ChartBar} from "../lib/market/chart-intervals";
export function useFormingMinute(scope:string,enabled:boolean,base:ChartBar|undefined,quote:FormingQuote|null,trade:FormingTrade|null,now:number){
 const [reading,setReading]=useState<{scope:string;value:FormingMinute|null}|null>(null);
 const last=useRef(0);
 const bid=quote?.bid,ask=quote?.ask,quoteTime=quote?.asOf,price=trade?.price,tradeTime=trade?.asOf;
 useEffect(()=>{
  if(!enabled)return;
  const timer=setTimeout(()=>{
   const frame=requestAnimationFrame(()=>{last.current=performance.now();setReading(old=>({scope,value:formingMinute(old?.scope===scope?old.value:null,base,bid!==undefined&&ask!==undefined&&quoteTime?{bid,ask,asOf:quoteTime}:null,price!==undefined&&tradeTime?{price,asOf:tradeTime}:null,now)}));});
   cleanup=()=>cancelAnimationFrame(frame);
  },Math.max(0,250-(performance.now()-last.current)));
  let cleanup=()=>{};
  return()=>{clearTimeout(timer);cleanup();};
 },[scope,enabled,base,bid,ask,quoteTime,price,tradeTime,now]);
 const value=enabled&&reading?.scope===scope?reading.value:null;
 return value&&Math.floor(Date.parse(value.bar.timestamp)/60000)===Math.floor(now/60000)&&now-value.asOf<=15000?value:null;
}
