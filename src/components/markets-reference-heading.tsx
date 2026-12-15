"use client";
import {useSyncExternalStore} from "react";
import {marketSessionState} from "@/lib/studio/market-session";
const subscribe=(notify:()=>void)=>{const id=window.setInterval(notify,15000);return()=>window.clearInterval(id);};
const clock=()=>Math.floor(Date.now()/15000)*15000;
const display=(at:Date,timeZone:string)=>new Intl.DateTimeFormat("en-GB",{timeZone,weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(at);
export function MarketsReferenceHeading({initialTime}:{initialTime:number}){
 const now=new Date(useSyncExternalStore(subscribe,clock,()=>initialTime));
 const session=marketSessionState(now);
 const labels={regular:"US Market Open","pre-market":"Pre-market","after-hours":"After-hours",overnight:"Overnight",closed:"US Market Closed"};
 return <header className="markets-reference-heading"><div className="markets-title-group"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.5" ry="10"/><path d="M2 12h20M4 6.5h16M4 17.5h16"/></svg><div><h1>Markets</h1><p>US stocks and ETFs · Prices, volume and session performance</p></div></div><div className="markets-session-clock"><span className="markets-status-pill" data-open={session==="regular"}><i/>{labels[session]}</span><div><strong>Regular session · 09:30–16:00 ET</strong><small>{display(now,"America/New_York")} ET · {display(now,"Africa/Nairobi")} EAT</small></div></div></header>;
}
