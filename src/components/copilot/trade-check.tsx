"use client";
import {sharedFetch} from "../../lib/shared-fetch";
import {useCallback,useEffect,useRef,useState} from "react";
import {hypotheticalExit,keepMinutes,moment,sessionDay,type CopilotReading} from "../../lib/copilot/trade";
import {eatTime,scheduleChecked,scheduleThrough} from "../../lib/copilot/events";
import {riskEvidence} from "../../lib/market/confirmed-risk";
import {pollWhileVisible} from "../../lib/copilot/poll";
import styles from "./copilot.module.css";
export const money=(v:number|null|undefined)=>v==null?"Unavailable":"$"+v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:Math.abs(v)<1?4:2});
export function TradeCheckReading({reading,compact=false}:{reading:CopilotReading;compact?:boolean}){
 const [shares,setShares]=useState("1"),[price,setPrice]=useState("");
 const status=moment(reading.flags,reading.session,reading.eventWarning),example=hypotheticalExit(Number(shares),Number(price),reading.hourRange);
 return <section className={compact?styles.compactReading:styles.panel} aria-label="Check this trade"><div className={compact?styles.reportSection:undefined}><h2>Check this trade · {reading.symbol}</h2><p className={styles.status}>{status.tone} Is now a bad moment? {status.label}</p><p>{status.reason}</p><small>Session: {reading.session} · IEX closed-minute coverage {reading.coverage==null?"unavailable":reading.coverage.toFixed(0)+"%"} · {eatTime(reading.asOf)}</small>
 <ul>{(Object.keys(riskEvidence) as (keyof typeof riskEvidence)[]).map(key=><li key={key}>{riskEvidence[key].label}: {reading.flags[key]===true?"Observed":reading.flags[key]===false?"Not observed":"Unavailable"}</li>)}</ul>
 </div><div className={compact?styles.reportSection:undefined}><h3>Is it cheap to trade?</h3><p>Quoted spread: {money(reading.spread?.dollars)} {reading.spread&&"("+reading.spread.percent.toFixed(3)+"%)"}</p><small>{reading.spread?reading.spread.source+" · "+reading.spread.status+" · "+eatTime(reading.spread.asOf):"No usable quote."} Fees and slippage are not included.</small>
 </div><div className={compact?styles.reportSection:undefined}><h3>Typical move</h3><dl><dt>1-minute ATR (14)</dt><dd>{money(reading.minuteAtr)}</dd><dt>Daily ATR (14)</dt><dd>{money(reading.dailyAtr)}</dd><dt>Observed average hourly range{reading.hourRangeSession&&" (from "+sessionDay(reading.hourRangeSession)+"'s session)"}</dt><dd>{money(reading.hourRange)}</dd></dl><small>{reading.minuteSource??"Minute data unavailable"}{reading.minuteAsOf&&" · "+eatTime(reading.minuteAsOf)}</small><small>{reading.dailySource??"Daily data unavailable"}{reading.dailyAsOf&&" · "+reading.dailyAsOf.slice(0,10)}</small><p>Hourly range is the high-to-low span of observed complete hours, not a forecast. An hourly range is not 60 times the minute ATR.</p>
 </div><div className={compact?styles.reportSection:undefined}><h3>Safety-exit example</h3><div className={styles.grid}><label>Shares<input inputMode="decimal" value={shares} onChange={e=>setShares(e.target.value)}/></label><label>Hypothetical entry price ($)<input inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)}/></label></div><p>Illustrative exit at 1.5× the observed hourly range: {money(example?.exit)}. Estimated loss at that exact exit: {money(example?.loss)}.</p><small>Educational only. Not an order or a maximum loss. Gaps, fees and slippage can make losses larger.</small>
 </div><div className={compact?styles.reportSection:undefined}><h3>Scheduled events</h3>{reading.eventWarning&&<p role="status">⚠ {reading.eventWarning}</p>}{reading.events.length?reading.events.map(e=><p key={e.at+e.title}><a href={e.url} target="_blank" rel="noreferrer">{e.title}</a> · {eatTime(e.at)}{e.tentative&&" (tentative)"}</p>):<p>No listed upcoming events in the next 45 days; coverage may be incomplete.</p>}<small>Official BLS/Fed schedule checked {scheduleChecked}, through {scheduleThrough}; dates may change. Issuer earnings shown only when known. Unscheduled news can occur.</small></div></section>;
}
export function useCopilotReading(symbol:string,autoRefresh=false){
 const [state,setState]=useState<{symbol:string;reading:CopilotReading|null;pending:boolean;error:string|null}>({symbol,reading:null,pending:autoRefresh,error:null});
 const request=useRef<{symbol:string;controller:AbortController}|null>(null);
 const refresh=useCallback(async()=>{
  if(request.current?.symbol===symbol)return;
  request.current?.controller.abort();
  const controller=new AbortController();request.current={symbol,controller};
  setState(old=>({symbol,reading:old.symbol===symbol?old.reading:null,pending:true,error:null}));
  try{
   const response=await sharedFetch("/api/market/copilot?"+new URLSearchParams({symbol}),{cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])});
   const data=await response.json();
   if(!response.ok||data.status!=="ok"||data.reading?.symbol!==symbol)throw Error();
   if(!controller.signal.aborted&&request.current?.controller===controller)setState(old=>({symbol,reading:keepMinutes(old.reading,data.reading),pending:false,error:null}));
  }catch{if(!controller.signal.aborted&&request.current?.controller===controller)setState(old=>({...old,pending:false,error:"Refresh unavailable. Showing last reading if available."}));}
  finally{if(request.current?.controller===controller)request.current=null;}
 },[symbol]);
 useEffect(()=>{
  if(!autoRefresh)return ()=>{request.current?.controller.abort();request.current=null;};
  const stop=pollWhileVisible(()=>void refresh(),document);
  return()=>{stop();request.current?.controller.abort();request.current=null;};
 },[autoRefresh,refresh]);
 return {...(state.symbol===symbol?state:{symbol,reading:null,pending:autoRefresh,error:null}),refresh};
}
export function CheckThisTrade({symbol}:{symbol:string}){
 const {reading,pending,error,refresh}=useCopilotReading(symbol);
 return <section className={styles.panel}><button onClick={refresh} disabled={pending}>{pending?"Loading…":reading?"Refresh trade context":"Check this trade"}</button>{error&&<p role="status">{error}</p>}{reading&&<TradeCheckReading reading={reading}/>}</section>;
}
