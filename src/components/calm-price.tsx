"use client";
import {memo,useEffect,useRef,useState} from "react";
import {useCalmFields} from "./use-calm-fields";
import {displayPrice} from "./symbol-research";
export const priceTick=(price:number)=>price>=1?.01:.000001;
export const CalmPrice=memo(function CalmPrice({price,loading=false,asOf}:{price?:number;loading?:boolean;asOf?:string}){
 const fields=useCalmFields({price,asOf});
 const previous=useRef<number|undefined>(fields.price),lastFlash=useRef(-Infinity);
 const [flash,setFlash]=useState<"up"|"down"|null>(null);
 useEffect(()=>{
  const old=previous.current;previous.current=fields.price;
  if(old===undefined||fields.price===undefined||Math.abs(fields.price-old)+1e-10<priceTick(fields.price)||performance.now()-lastFlash.current<1000)return;
  lastFlash.current=performance.now();
  const frame=requestAnimationFrame(()=>setFlash(fields.price!>old?"up":"down"));
  return()=>cancelAnimationFrame(frame);
 },[fields.price]);
 useEffect(()=>{if(!flash)return;const timer=setTimeout(()=>setFlash(null),300);return()=>clearTimeout(timer);},[flash]);
 if(fields.price===undefined&&loading)return <span className="radar-watch-skeleton" role="status" aria-label="Loading quote"/>;
 return <span className="radar-calm-number" data-watch-flash={flash??undefined} title={fields.asOf?"Last observation "+fields.asOf:undefined}>{fields.price!==undefined?displayPrice(fields.price):"Unavailable"}</span>;
});
