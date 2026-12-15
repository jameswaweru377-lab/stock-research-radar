"use client";
import {useEffect,useState} from "react";
import {moveShape,type MoveShape} from "../lib/market/move-shape";
import type {SteadyMoversResult} from "../lib/market/steady-movers";
import {marketSessionState} from "../lib/studio/market-session";
/** Best effort: if the steadiness data is not available, rows simply show no tag. */
export function useMoveShapes(){
 const [shapes,setShapes]=useState<Record<string,MoveShape>>({});
 useEffect(()=>{
  const c=new AbortController();
  async function load(){
   try{
    const r=await fetch("/api/momentum/steady",{cache:"no-store",signal:c.signal});
    if(!r.ok)return;
    const d=await r.json() as SteadyMoversResult;
    if(c.signal.aborted||d.status!=="ok")return;
    setShapes(Object.fromEntries(d.rows.map(row=>[row.symbol,moveShape(row)])));
   }catch{/* no tags */}
  }
  const first=window.setTimeout(()=>void load(),0);
  const t=window.setInterval(()=>{if(!document.hidden&&marketSessionState(new Date())==="regular")void load();},120_000);
  return()=>{c.abort();clearTimeout(first);clearInterval(t);};
 },[]);
 return shapes;
}
