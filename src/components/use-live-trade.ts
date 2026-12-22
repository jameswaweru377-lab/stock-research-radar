"use client";
import {useEffect,useState} from "react";
import {marketSessionState} from "../lib/studio/market-session";

export type LiveTrade={symbol:string;p:number;t:string};

/** The newest IEX trade from the shared market stream the full chart uses. Regular session and visible tab only;
 * null when off, closed or not yet connected, so callers keep their snapshot price. */
export function useLiveTrade(symbol:string,enabled=true){
 const [trade,setTrade]=useState<LiveTrade|null>(null);
 useEffect(()=>{
  if(!enabled)return;
  let ws:WebSocket|undefined,retry:ReturnType<typeof setTimeout>|undefined,disposed=false,connecting=false,attempt=0;
  const stop=()=>{if(retry)clearTimeout(retry);retry=undefined;const s=ws;ws=undefined;if(s&&s.readyState<2)s.close(1000,"price card cleanup");};
  const schedule=()=>{if(disposed||retry)return;const delay=[1000,2000,5000,10000,30000][Math.min(attempt++,4)];retry=setTimeout(()=>{retry=undefined;void connect();},delay);};
  async function connect(){
   if(disposed||connecting||ws)return;
   if(document.visibilityState!=="visible"||marketSessionState(new Date())!=="regular"){stop();setTrade(null);return;}
   connecting=true;
   try{
    const r=await fetch("/api/market/stream-ticket?"+new URLSearchParams({symbol}),{cache:"no-store",credentials:"same-origin"});
    const d=await r.json().catch(()=>null);
    if(!r.ok||typeof d?.ticket!=="string"||typeof d?.url!=="string")throw new Error("no ticket");
    if(disposed)return;
    const s=new WebSocket(d.url+"?ticket="+encodeURIComponent(d.ticket));ws=s;
    s.onmessage=event=>{if(disposed||ws!==s)return;try{const m=JSON.parse(String(event.data));
     if(m?.type!=="trade")return;const t=m.data;
     if(!t||typeof t.t!=="string"||!Number.isFinite(Date.parse(t.t))||!Number.isFinite(t.p)||t.p<=0)return;
     attempt=0;setTrade(old=>old?.symbol===symbol&&Date.parse(old.t)>=Date.parse(t.t)?old:{symbol,p:t.p,t:t.t});
    }catch{/* ignore malformed frames */}};
    s.onerror=()=>{try{s.close();}catch{}};
    s.onclose=()=>{if(ws===s){ws=undefined;schedule();}};
   }catch{schedule();}finally{connecting=false;}
  }
  void connect();
  // Close outside the regular session or in a hidden tab; reconnect when it comes back.
  const check=()=>{if(document.visibilityState!=="visible"||marketSessionState(new Date())!=="regular"){stop();setTrade(null);}else if(!ws&&!retry)void connect();};
  const timer=window.setInterval(check,15_000);
  document.addEventListener("visibilitychange",check);
  return()=>{disposed=true;stop();window.clearInterval(timer);document.removeEventListener("visibilitychange",check);};
 },[symbol,enabled]);
 return enabled&&trade?.symbol===symbol?trade:null;
}
