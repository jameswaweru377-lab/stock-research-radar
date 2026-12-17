"use client";
import {useEffect,useState} from "react";
import {RiskState} from "./confirmed-risk-observations";
import type {RiskFlags} from "../lib/market/confirmed-risk";
type Reading={vwapDistance:number|null;flags:RiskFlags;coveragePct:number|null;asOf:string|null};
export function CryptoRiskTest({symbol,now}:{symbol:string;now:number}){
 const [state,setState]=useState<{symbol:string;data:Reading|null}|null>(null);
 useEffect(()=>{const controller=new AbortController();let busy=false;const load=async()=>{
  if(busy||document.visibilityState!=="visible")return;busy=true;
  try{const r=await fetch("/api/crypto/risk-test?symbol="+encodeURIComponent(symbol),{signal:controller.signal,cache:"no-store"});const data=await r.json();if(!controller.signal.aborted)setState({symbol,data:r.ok&&data.status==="ok"?data:null});}catch{if(!controller.signal.aborted)setState({symbol,data:null});}finally{busy=false;}
 };void load();const timer=setInterval(load,60000);return()=>{controller.abort();clearInterval(timer);};},[symbol]);
 if(state?.symbol!==symbol)return <section aria-busy="true"><h3>Risk observations</h3><p role="status">Loading…</p><div aria-hidden="true" style={{height:48,borderRadius:6,background:"var(--line)",opacity:.45}}/></section>;
 const data=state.data;
 if(!data||!data.asOf||!Number.isFinite(Date.parse(data.asOf))||now-Date.parse(data.asOf)>120000)return <section><h3>Risk observations</h3><p>Unavailable. Crypto risk observations require owner access and current closed bars.</p></section>;
 return <section><h3>Risk observations</h3><p>Test mode: validated on US stocks only, not crypto.</p><p>VWAP test anchor: 00:00 UTC</p><p>Price vs today’s average: {data.vwapDistance==null?"Unavailable":(data.vwapDistance>=0?"+":"")+data.vwapDistance.toFixed(2)+"%"}</p><p>Opening volatility: Not applicable (24/7)</p><p>Sharp drop in the last 10 minutes: <RiskState value={data.flags.F}/></p><p>Closed minute coverage: {data.coveragePct==null?"Unavailable":data.coveragePct.toFixed(1)+"%"}</p></section>;
}
