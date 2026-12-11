"use client";
import {useSyncExternalStore} from "react";
import {easternInstant,upcomingEvents} from "../lib/copilot/events";
import {marketSessionOpen} from "../lib/studio/market-session";
import styles from "./overview-layout.module.css";

const eat=(at:string,options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",...options}).format(new Date(at));
const time:Intl.DateTimeFormatOptions={hour:"2-digit",minute:"2-digit",hourCycle:"h23"};
/** "Open now", "Today 17:30" or "Mon 17:30" (East Africa Time) for the next regular US session. */
export function nextOpenLabel(now:Date){
 if(marketSessionOpen(now))return "Open now";
 for(let offset=0;offset<12;offset++){
  const date=new Date(now.valueOf()+offset*86_400_000).toISOString().slice(0,10),open=easternInstant(date,"09:30");
  if(Date.parse(open)>now.valueOf()&&marketSessionOpen(new Date(open))){
   const today=eat(open,{dateStyle:"short"})===eat(now.toISOString(),{dateStyle:"short"});
   return (today?"Today ":eat(open,{weekday:"short"})+" ")+eat(open,time)+" EAT";
  }
 }
 return "Unavailable";
}
const subscribe=(listener:()=>void)=>{const id=window.setInterval(listener,60_000);return()=>window.clearInterval(id);};
/** Rows that depend on the viewer's clock; rendered only in the browser so server and client agree. */
export function MarketTiming(){
 const minute=useSyncExternalStore(subscribe,()=>Math.floor(Date.now()/60_000),()=>null);
 const now=minute===null?null:new Date(minute*60_000);
 const next=now?upcomingEvents("SPY",now).find(e=>Date.parse(e.at)>=now.valueOf()):undefined;
 return <dl className={styles.rows}>
  <div><dt>US market opens</dt><dd>{now?nextOpenLabel(now):"…"}</dd></div>
  <div><dt>Next big event</dt><dd>{!now?"…":next?next.title.replace("Fed interest rate decision","Fed decision")+", "+eat(next.at,{day:"numeric",month:"short"})+" "+eat(next.at,time):"None listed"}</dd></div>
 </dl>;
}
