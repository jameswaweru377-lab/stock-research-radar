"use client";

import {useEffect,useState} from "react";
import type {CryptoPair} from "../lib/market/crypto-market";
import {positive,type ChartTrade,type ChartQuote} from "../lib/market/chart-intervals";

type StreamQuote={t:string;bp:number;ap:number};
type Connection="connecting"|"ready"|"fallback"|"paused";
type StreamState={symbol:CryptoPair;connection:Connection;reason:string|null;trades:ChartTrade[];quotes:ChartQuote[];quote:StreamQuote|null;latestTradeAt:number|null};
const initial=(symbol:CryptoPair):StreamState=>({symbol,connection:"connecting",reason:null,trades:[],quotes:[],quote:null,latestTradeAt:null});

export function useCryptoStream(symbol:CryptoPair,enabled:boolean){
 const [state,setState]=useState<StreamState>(()=>initial(symbol));
 useEffect(()=>{
  if(!enabled)return;
  let disposed=false,attempt=0,epoch=0,stream:WebSocket|undefined,controller:AbortController|undefined;
  let upstreamPolicy=false;
  let freshness:ReturnType<typeof setTimeout>|undefined;
  let retry:ReturnType<typeof setTimeout>|undefined,timeout:ReturnType<typeof setTimeout>|undefined;
  const update=(patch:Partial<StreamState>)=>{if(!disposed)setState(old=>({...(old.symbol===symbol?old:initial(symbol)),...patch}));};
  function stop(){
   epoch++;if(freshness)clearTimeout(freshness);freshness=undefined;
   if(retry)clearTimeout(retry);retry=undefined;
   if(timeout)clearTimeout(timeout);timeout=undefined;
   controller?.abort();controller=undefined;
   const ws=stream;stream=undefined;
   if(ws&&ws.readyState<2)ws.close(1000,"crypto chart cleanup");
  }
  function fallback(reason:string){
   if(disposed)return;
   stop();update({connection:"fallback",reason});
   if(document.visibilityState==="visible"){
    const delay=[1000,2000,5000,10000,30000][Math.min(attempt++,4)];
    retry=setTimeout(()=>{retry=undefined;void connect();},delay);
   }
  }
  function armFreshness(){if(freshness)clearTimeout(freshness);freshness=setTimeout(()=>{if(!upstreamPolicy)update({connection:"fallback",reason:"Feed stale: no fresh market update for 15 seconds."});},15000);}
  async function connect(){
   if(disposed||document.visibilityState!=="visible")return;
   const generation=++epoch;
   update({connection:"connecting",reason:null,latestTradeAt:null,quote:null});
   controller=new AbortController();
   let endpointHost="shared market-stream Worker";
   timeout=setTimeout(()=>fallback("Live stream connection to "+endpointHost+" timed out."),15000);
   try{
    const response=await fetch("/api/market/stream-ticket?"+new URLSearchParams({symbol}),{cache:"no-store",credentials:"same-origin",signal:controller.signal});
    const data=await response.json();
    if(disposed||generation!==epoch)return;
    if(!response.ok||typeof data.ticket!=="string"||typeof data.url!=="string")throw new Error(data.reason??"Crypto stream authorization unavailable.");
    const url=new URL(data.url);
    if(url.protocol!=="wss:"&&url.protocol!=="ws:")throw new Error("Invalid market stream URL.");
    endpointHost=url.host;
    let transportError=false;
    url.searchParams.set("ticket",data.ticket);
    const ws=new WebSocket(url);stream=ws;
    ws.onmessage=event=>{
     if(disposed||generation!==epoch)return;
     try{
      const msg=JSON.parse(String(event.data));
      if(msg.type==="ready"&&msg.symbol===symbol){
       if(timeout)clearTimeout(timeout);timeout=undefined;
       if(!upstreamPolicy)update({connection:"ready",reason:null});armFreshness();return;
      }
      if(msg.type==="stream-error"){if(timeout)clearTimeout(timeout);timeout=undefined;if(msg.source==="alpaca"&&[401,402,406,409].includes(Number(msg.code)))upstreamPolicy=true;if(!upstreamPolicy||msg.source==="alpaca")update({connection:"fallback",reason:typeof msg.reason==="string"?msg.reason:"Crypto stream unavailable."});return;}
      const t=msg.data;
      if(!t||typeof t.t!=="string"||!Number.isFinite(Date.parse(t.t)))return;
      const receivedAt=Date.now();
      const observedAt=Date.parse(t.t);
      if(observedAt>receivedAt)return;
      if(receivedAt-observedAt<15000&&((msg.type==="trade"&&positive(t.p)&&positive(t.s))||(msg.type==="quote"&&positive(t.bp)&&positive(t.ap)&&t.ap>=t.bp))){attempt=0;upstreamPolicy=false;armFreshness();update({connection:"ready",reason:null});}
      if(msg.type==="trade"&&positive(t.p)&&positive(t.s))setState(old=>{
       const current=old.symbol===symbol?old:initial(symbol);
       return {...current,latestTradeAt:Math.max(current.latestTradeAt??0,observedAt),trades:[...current.trades,{t:t.t,p:t.p,s:t.s}].slice(-10000)};
      });
      if(msg.type==="quote"&&positive(t.bp)&&positive(t.ap)&&t.ap>=t.bp)setState(old=>{
       const current=old.symbol===symbol?old:initial(symbol);
       const currentTime=current.quote?Date.parse(current.quote.t):NaN,incomingTime=Date.parse(t.t);
       const latest=Number.isFinite(currentTime)&&Number.isFinite(incomingTime)&&currentTime>incomingTime?current.quote:{t:t.t,bp:t.bp,ap:t.ap};
       const last=current.quotes.at(-1);
       const duplicate=!!last&&last.t===t.t&&last.bp===t.bp&&last.ap===t.ap;
       return {...current,quote:latest,quotes:duplicate?current.quotes:[...current.quotes,{t:t.t,bp:t.bp,ap:t.ap}].slice(-10000)};
      });
     }catch{/* Ignore malformed provider events. */}
    };
    ws.onerror=()=>{if(generation===epoch)transportError=true;};
    ws.onclose=event=>{
     if(generation===epoch)fallback("Crypto stream WebSocket to "+endpointHost+" closed (code "+event.code+(event.reason?": "+event.reason:"")+(transportError?"; browser transport error":"") + ").");
    };
   }catch(error){
    if(generation===epoch&&!disposed)fallback(error instanceof Error?error.message:"Crypto stream unavailable.");
   }
  }
  function visibility(){
   stop();
   if(document.visibilityState==="visible")void connect();
   else update({connection:"paused"});
  }
  document.addEventListener("visibilitychange",visibility);
  visibility();
  return()=>{disposed=true;stop();document.removeEventListener("visibilitychange",visibility);};
 },[symbol,enabled]);
 return state.symbol===symbol?state:initial(symbol);
}
