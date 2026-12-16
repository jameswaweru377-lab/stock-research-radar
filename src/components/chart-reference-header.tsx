"use client";
import {businessKind} from "../lib/business-color";
import Link from "next/link";
import {useSyncExternalStore} from "react";
import {ChartSymbolSearch,chartCompanyName} from "./chart-symbol-panel";
import {CompanyLogo} from "./company-logo";
import {WatchlistButton} from "./watchlist-button";
import {AccountProfile} from "./account-profile";
import {NotificationBadge} from "./server-notification-inbox";
import {chartPrice,chartChange} from "../lib/market/chart-viewport";
import type {ChartBar} from "../lib/market/chart-intervals";
import type {DisplayQuote} from "../lib/market/display-quote";
import {formatSessionChange} from "../lib/market/display-session-change";
import type {marketSessionState} from "../lib/studio/market-session";

type BidAsk={bid:number;ask:number;asOf:string;source:string};
const number=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?"Unavailable":chartPrice(n);
const volume=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?"Unavailable":new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:2}).format(n);
const clock=(n:number)=>new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(n)+" EAT";
const date=(s:string)=>new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(s))+" EAT";
const subscribeHydration=()=>()=>{};
const sessions={regular:"Regular · Open","pre-market":"Pre-market","after-hours":"After hours",overnight:"Overnight",closed:"Closed"};
export function ChartReferenceHeader({symbol,companyName,exchange,last,previous,completed,bidAsk,averageVolume,volumeDate,now,session,status}:{symbol:string;companyName?:string;exchange?:string;last?:ChartBar;previous?:ChartBar;completed?:DisplayQuote;bidAsk:BidAsk|null;averageVolume?:number|null;volumeDate?:string;now:number;session:ReturnType<typeof marketSessionState>;status:string}){
 const hydrated=useSyncExternalStore(subscribeHydration,()=>true,()=>false);
 const name=companyName||chartCompanyName(symbol),delta=last&&previous&&previous.close>0?last.close-previous.close:null;
 const percent=delta!=null&&previous?delta/previous.close*100:null;
 const spread=bidAsk&&bidAsk.ask>=bidAsk.bid?bidAsk.ask-bidAsk.bid:null;
 const mid=bidAsk?(bidAsk.bid+bidAsk.ask)/2:0;
 return <div className="chart-reference-header">
  <header className="chart-reference-top"><ChartSymbolSearch symbol={symbol}/><div className="chart-reference-utilities"><span className="chart-reference-session" data-open={hydrated&&session==="regular"} title={hydrated?status:undefined}><i/>US Market: <strong>{hydrated?sessions[session]:"Checking session"}</strong></span><time>{hydrated?clock(now):"— EAT"}</time><Link className="radar-icon-button relative" href="/notifications" aria-label="Chart notifications" title="Notifications"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M6 10a6 6 0 0 1 12 0v3l2 3H4l2-3v-3M10 19a2 2 0 0 0 4 0"/></svg><NotificationBadge/></Link><Link className="radar-icon-button" href="/account" aria-label="Chart settings" title="Settings"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="m19 13 2 1-2 4-2-1-2 1v2h-5v-2l-2-1-2 1-2-4 2-1v-2l-2-1 2-4 2 1 2-1V4h5v2l2 1 2-1 2 4-2 1v2Z"/></svg></Link><AccountProfile/></div></header>
  <section className="chart-reference-instrument" data-kind={businessKind(symbol)} aria-label="Instrument quote summary">
   <div className="chart-reference-identity"><CompanyLogo symbol={symbol} size={44}/><div><strong>{symbol}</strong><small title={name}>{name===symbol?exchange??"US equity":name}</small></div></div>
   <div className="chart-reference-price" title={last?status+" · "+date(last.timestamp):"Chart observation unavailable"}><div><strong>{number(last?.close)}</strong>{delta!=null&&last&&<span data-tone={delta>0?"positive":delta<0?"negative":undefined}>{delta>0?"+":delta<0?"−":""}{chartChange(Math.abs(delta),last.close)} ({formatSessionChange(percent)})</span>}</div><small>Last chart candle{delta!=null?" · vs prior candle":""}</small></div>
   <dl className="chart-reference-stats"><div title={completed?completed.source+" · "+completed.date:"Completed SIP quote unavailable"}><dt>Last Close</dt><dd>{number(completed?.price)}</dd></div><div title={bidAsk?bidAsk.source+" · "+date(bidAsk.asOf):"Quote unavailable"}><dt>Bid × Ask</dt><dd>{bidAsk?number(bidAsk.bid)+" × "+number(bidAsk.ask):"Unavailable"}</dd></div><div title={bidAsk?bidAsk.source+" · "+date(bidAsk.asOf):"Spread unavailable"}><dt>Spread</dt><dd>{spread!=null?chartChange(spread,mid)+(mid>0?" ("+(spread/mid*100).toFixed(2)+"%)":""):"Unavailable"}</dd></div><div title={completed?completed.source+" · "+completed.date:"Completed session volume unavailable"}><dt>Session Vol</dt><dd>{volume(completed?.volume)}</dd></div><div title={volumeDate?"Published listing snapshot · "+volumeDate:"Average daily volume unavailable"}><dt>Avg Daily Vol</dt><dd>{volume(averageVolume)}</dd></div></dl>
   <div className="chart-reference-identity-actions"><WatchlistButton symbol={symbol} compact/><details className="chart-reference-more"><summary aria-label="Instrument actions" title="More instrument actions">⋯</summary><div><Link href={"/stocks/"+encodeURIComponent(symbol)}>Company overview</Link><Link href="/data-coverage">Data coverage</Link><Link href="/portfolio">Paper portfolio</Link></div></details></div>
  </section>
 </div>;
}
