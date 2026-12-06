"use client";
import {useRef,useState} from "react";
import {hypotheticalExit,moment,type CopilotReading} from "../../lib/copilot/trade";
import {eatTime,scheduleChecked,scheduleThrough} from "../../lib/copilot/events";
import {riskEvidence} from "../../lib/market/confirmed-risk";
import styles from "./copilot.module.css";
export const money=(v:number|null|undefined)=>v==null?"Unavailable":"$"+v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:Math.abs(v)<1?4:2});
export function TradeCheckReading({reading}:{reading:CopilotReading}){
 const [shares,setShares]=useState("1"),[price,setPrice]=useState("");
 const status=moment(reading.flags,reading.session,reading.eventWarning),example=hypotheticalExit(Number(shares),Number(price),reading.hourRange);
 return <section className={styles.panel} aria-label="Check this trade"><h2>Check this trade · {reading.symbol}</h2><p className={styles.status}>{status.tone} Is now a bad moment? {status.label}</p><p>{status.reason}</p><small>Session: {reading.session} · IEX closed-minute coverage {reading.coverage==null?"unavailable":reading.coverage.toFixed(0)+"%"} · {eatTime(reading.asOf)}</small>
 <ul>{(Object.keys(riskEvidence) as (keyof typeof riskEvidence)[]).map(key=><li key={key}>{riskEvidence[key].label}: {reading.flags[key]===true?"Observed":reading.flags[key]===false?"Not observed":"Unavailable"}</li>)}</ul>
 <h3>Is it cheap to trade?</h3><p>Quoted spread: {money(reading.spread?.dollars)} {reading.spread&&"("+reading.spread.percent.toFixed(3)+"%)"}</p><small>{reading.spread?reading.spread.source+" · "+reading.spread.status+" · "+eatTime(reading.spread.asOf):"No usable quote."} Fees and slippage are not included.</small>
 <h3>Typical move</h3><dl><dt>1-minute ATR (14)</dt><dd>{money(reading.minuteAtr)}</dd><dt>Daily ATR (14)</dt><dd>{money(reading.dailyAtr)}</dd><dt>Observed average hourly range</dt><dd>{money(reading.hourRange)}</dd></dl><small>{reading.minuteSource??"Minute data unavailable"}{reading.minuteAsOf&&" · "+eatTime(reading.minuteAsOf)}</small><small>{reading.dailySource??"Daily data unavailable"}{reading.dailyAsOf&&" · "+reading.dailyAsOf.slice(0,10)}</small><p>Hourly range is the high-to-low span of observed complete hours, not a forecast. An hourly range is not 60 times the minute ATR.</p>
 <h3>Safety-exit example</h3><div className={styles.grid}><label>Shares<input inputMode="decimal" value={shares} onChange={e=>setShares(e.target.value)}/></label><label>Hypothetical entry price ($)<input inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)}/></label></div><p>Illustrative exit at 1.5× the observed hourly range: {money(example?.exit)}. Estimated loss at that exact exit: {money(example?.loss)}.</p><small>Educational only. Not an order or a maximum loss. Gaps, fees and slippage can make losses larger.</small>
 <h3>Scheduled events</h3>{reading.eventWarning&&<p role="status">⚠ {reading.eventWarning}</p>}{reading.events.length?reading.events.map(e=><p key={e.at+e.title}><a href={e.url} target="_blank" rel="noreferrer">{e.title}</a> · {eatTime(e.at)}{e.tentative&&" (tentative)"}</p>):<p>No listed upcoming events in the next 45 days; coverage may be incomplete.</p>}<small>Official BLS/Fed schedule checked {scheduleChecked}, through {scheduleThrough}; dates may change. Issuer earnings shown only when known. Unscheduled news can occur.</small></section>;
}
export function useCopilotReading(symbol:string){
 const [state,setState]=useState<{symbol:string;reading:CopilotReading|null;pending:boolean;error:string|null}>({symbol,reading:null,pending:false,error:null});
 const generation=useRef(0);
 async function refresh(){const id=++generation.current;setState({symbol,reading:null,pending:true,error:null});try{const response=await fetch("/api/market/copilot?"+new URLSearchParams({symbol}),{cache:"no-store",signal:AbortSignal.timeout(20000)});const data=await response.json();if(!response.ok||data.status!=="ok"||data.reading?.symbol!==symbol)throw Error();if(generation.current===id)setState({symbol,reading:data.reading,pending:false,error:null});}catch{if(generation.current===id)setState({symbol,reading:null,pending:false,error:"Context unavailable. Try again."});}}
 return {...(state.symbol===symbol?state:{symbol,reading:null,pending:false,error:null}),refresh};
}
export function CheckThisTrade({symbol}:{symbol:string}){
 const {reading,pending,error,refresh}=useCopilotReading(symbol);
 return <section className={styles.panel}><button onClick={refresh} disabled={pending}>{pending?"Loading…":reading?"Refresh trade context":"Check this trade"}</button>{error&&<p role="status">{error}</p>}{reading&&<TradeCheckReading reading={reading}/>}</section>;
}
