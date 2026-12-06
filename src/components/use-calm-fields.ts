"use client";
import {useEffect,useRef,useState} from "react";
export type CalmFields=Record<string,string|number|boolean|null|undefined>;
/** Retain the last observed value per field; missing data never erases it. */
export function mergeCalmFields<T extends CalmFields>(previous:T,next:T):T{
 let result=previous;
 for(const key of Object.keys(next) as (keyof T)[]){
  const value=next[key];
  if(value==null||Object.is(value,previous[key]))continue;
  if(result===previous)result={...previous};
  result[key]=value;
 }
 return result;
}
/** One pending animation frame, with a latest-value queue and a 250ms minimum gap. */
export function useCalmFields<T extends CalmFields>(incoming:T):T{
 const [value,setValue]=useState(incoming);
 const latest=useRef(incoming),last=useRef(0),timer=useRef<ReturnType<typeof setTimeout>|null>(null),frame=useRef(0);
 useEffect(()=>{
  latest.current=mergeCalmFields(latest.current,incoming);
  if(timer.current!==null||frame.current)return;
  timer.current=setTimeout(()=>{
   timer.current=null;
   frame.current=requestAnimationFrame(()=>{frame.current=0;last.current=performance.now();setValue(old=>mergeCalmFields(old,latest.current));});
  },Math.max(0,250-(performance.now()-last.current)));
 },[incoming]);
 useEffect(()=>()=>{if(timer.current!==null)clearTimeout(timer.current);cancelAnimationFrame(frame.current);timer.current=null;frame.current=0;},[]);
 return value;
}
