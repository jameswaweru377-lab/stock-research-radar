"use client";
import Link from "next/link";
import {useSyncExternalStore} from "react";
import {CurrencySelector} from "./currency";
import {marketSessionOpen} from "../lib/studio/market-session";

const stroke={fill:"none",stroke:"currentColor",strokeWidth:1.7,strokeLinecap:"round" as const,strokeLinejoin:"round" as const};
/** Icons for the Ranked reference sidebar only. */
export function RankedIcon({name}:{name:string}){
 return <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
  {name==="home"&&<path d="M3.5 11 12 3.8 20.5 11M5.5 9.5V20h4.5v-5.5h4V20h4.5V9.5"/>}
  {name==="trophy"&&<><path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0V4Z"/><path d="M7.5 6H4.5v1.5A3 3 0 0 0 7.8 10.4M16.5 6h3v1.5a3 3 0 0 1-3.3 2.9M12 14v4M8.5 20h7"/></>}
  {name==="globe"&&<><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.400 5.700 12 3Z"/></>}
  {name==="bolt"&&<path d="m13 2.5-8 11h6l-1 8 9-12h-6.200L13 2.500Z"/>}
  {name==="star"&&<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.300 2.800 1-5.900-4.200-4.100 5.900-.8L12 3.500Z"/>}
  {name==="cloud"&&<path d="M7 18a4.500 4.500 0 0 1-.6-8.900A6 6 0 0 1 18 10.300 3.900 3.900 0 0 1 17.500 18H7Z"/>}
  {name==="person"&&<><circle cx="9.500" cy="8" r="3.300"/><path d="M3.500 20v-1.500A4.500 4.500 0 0 1 8 14h3a4.500 4.500 0 0 1 4.500 4.500V20M17 6.500l4 4M21 6.500l-4 4"/></>}
  {name==="db"&&<><ellipse cx="12" cy="5.500" rx="7" ry="3"/><path d="M5 5.500v6c0 1.700 3.100 3 7 3s7-1.300 7-3v-6M5 11.500v6c0 1.700 3.100 3 7 3s7-1.300 7-3v-6"/></>}
 </svg>;
}
export const rankedNavIcons:Record<string,string>={overview:"home",ranked:"trophy",markets:"globe",movers:"bolt",watchlist:"star"};

/** Account sync, profile menu and currency switch, in the reference order. */
export function RankedSidebarExtras(){
 return <div className="rk-side-extra">
  <div className="rk-side-divider"/>
  <Link href="/account" className="rk-side-row" aria-label="Account Sync"><RankedIcon name="cloud"/><span>Account Sync</span><i className="rk-side-check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m6 12.500 4 4 8-9"/></svg></i></Link>
  <details className="rk-side-details">
   <summary className="rk-side-row"><RankedIcon name="person"/><span>Profile &amp; Settings</span><svg className="rk-side-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
   <div className="rk-side-menu">
    <Link href="/account">Account &amp; sync</Link><Link href="/portfolio">Paper portfolio</Link><Link href="/paper-results">My practice results</Link>
    <Link href="/chart/NVDA">Charts</Link><Link href="/tools">Tools</Link><Link href="/notifications/settings">Notification settings</Link>
   </div>
  </details>
  <div className="rk-side-currency"><RankedIcon name="db"/><CurrencySelector segmented/></div>
 </div>;
}
const subscribe=(notify:()=>void)=>{const t=window.setInterval(notify,15_000);return()=>window.clearInterval(t);};
const read=()=>marketSessionOpen(new Date());
/** Regular-session hours in New York and East Africa Time, for today's date. */
function hours(){
 const at=(zone:string)=>new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 const now=new Date(),ny=new Date(now.toLocaleString("en-US",{timeZone:"America/New_York"})),utc=new Date(now.toLocaleString("en-US",{timeZone:"UTC"}));
 const offsetMin=Math.round((utc.getTime()-ny.getTime())/60000);
 const open=new Date(Date.UTC(2000,0,1,9,30)+offsetMin*60000),close=new Date(Date.UTC(2000,0,1,16,0)+offsetMin*60000);
 return {et:"09:30 – 16:00 ET",eat:at("Africa/Nairobi").format(open)+" – "+at("Africa/Nairobi").format(close)+" EAT"};
}
export function RankedMarketCard(){
 const open=useSyncExternalStore(subscribe,read,()=>null);
 const h=hours();
 return <div className="rk-market-card" data-open={open===null?undefined:open}>
  <div className="rk-market-head"><i aria-hidden="true"/><strong>US Market</strong>{open!==null&&<span>{open?"Open":"Closed"}</span>}</div>
  <p>Regular · {h.et}</p><p>{h.eat}</p>
  <svg viewBox="0 0 220 70" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="rkfade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#19c37d" stopOpacity=".35"/><stop offset="1" stopColor="#19c37d" stopOpacity="0"/></linearGradient></defs><path d="M0 62 28 55 52 58 80 44 104 48 132 30 158 36 188 14 220 8V70H0Z" fill="url(#rkfade)"/><path d="M0 62 28 55 52 58 80 44 104 48 132 30 158 36 188 14 220 8" fill="none" stroke="#19c37d" strokeWidth="2"/></svg>
 </div>;
}
