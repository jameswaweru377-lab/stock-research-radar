"use client";
import {businessKind} from "../lib/business-color";
import {shortCompanyName} from "../lib/market/company-name";
import {chartPrice} from "../lib/market/chart-viewport";
import type {ChartBar} from "../lib/market/chart-intervals";
import type {DisplayQuote} from "../lib/market/display-quote";
import {displaySessionChange} from "../lib/market/display-session-change";
import {currentSessionQuote} from "../lib/market/session-quote";
import {marketSnapshotEvidence} from "../lib/market/snapshot-display";
import {easternInstant} from "../lib/copilot/events";
import {marketSessionDate,regularCloseTime,type MarketSessionState} from "../lib/studio/market-session";
import {chartCompanyName} from "./chart-symbol-panel";
import {WatchlistButton} from "./watchlist-button";

const clock=(ms:number)=>new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(ms);
const observedClock=(value:string|undefined)=>{const ms=Date.parse(value??"");return Number.isFinite(ms)?new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(ms)+" EAT":null;};
const words:Record<MarketSessionState,string>={regular:"New York is open","pre-market":"Before the open","after-hours":"After hours",overnight:"Overnight",closed:"New York is closed"};
export type RegularTileQuote={price:number;change:number|null;asOf:string;source:string};

/** Use a regular-session trade and its own feed's dated previous close from the
 * same validated snapshot. A chart candle or a midpoint is not that trade. */
export function regularTileQuote(value:unknown,symbol:string,now:Date):RegularTileQuote|null{
 const quote=currentSessionQuote(value,symbol,now),snapshot=marketSnapshotEvidence(value,symbol);
 const trade=snapshot?.latestTrade;
 if(!quote||quote.status!=="current"||quote.session!=="regular"||quote.priceKind!=="last-trade"||
    !snapshot||!trade||trade.status!=="current"||trade.price!==quote.price||trade.asOf!==quote.asOf)return null;
 const feed=snapshot.feed==="IEX"?"iex":snapshot.feed;
 if((feed!=="iex"&&feed!=="delayed_sip")||feed!==quote.feed)return null;
 const prior=snapshot.previousDailyBar;
 const change=prior?.status==="historical"&&prior.close===quote.previousClose&&prior.asOf===quote.previousCloseAsOf
  ?displaySessionChange(quote.price,quote.asOf,feed,quote)?.percent??null:null;
 return {price:quote.price,change,asOf:quote.asOf,source:snapshot.source};
}
/** Prefer a verified regular trade/reference pair; extended hours keep their official-close comparison. */
export function tileReading(last:Pick<ChartBar,"close">|undefined,close:Pick<DisplayQuote,"price"|"changePercent">|undefined,session:MarketSessionState,regular?:RegularTileQuote|null){
 if(session==="regular")return {price:regular?.price??last?.close??close?.price??null,change:regular?.change??null,since:regular?.change!=null?"vs prior close":""};
 if(session==="closed"&&close)return {price:close.price,change:close.changePercent??null,since:"on the last day"};
 if(!last)return {price:close?.price??null,change:null,since:""};
 return {price:last.close,change:close&&close.price>0?(last.close/close.price-1)*100:null,since:"since the close"};
}
export function ChartPriceTile({symbol,sector,name,last,close,regular,bidAsk,session,now,status}:{symbol:string;sector?:string;name?:string;last?:ChartBar;close?:DisplayQuote;regular?:RegularTileQuote|null;bidAsk:{bid:number;ask:number;asOf:string;source:string}|null;session:MarketSessionState;now:number|null;status:string}){
 const {price,change,since}=tileReading(last,close,session,regular),date=now===null?null:marketSessionDate(new Date(now));
 const from=date?Date.parse(easternInstant(date,"09:30")):null,until=date?Date.parse(easternInstant(date,regularCloseTime(date))):null;
 const done=session==="regular"&&now!==null&&from!==null&&until!==null?Math.max(0,Math.min(100,(now-from)/(until-from)*100)):null;
 const label=shortCompanyName(name||chartCompanyName(symbol));
 const regularSource=(regular?[regular.source,observedClock(regular.asOf)]:last?["Last chart candle",observedClock(last.timestamp)]:close?["Completed SIP session",close.date]:[]).filter(Boolean).join(" · ");
 return <section className="chart-price-tile" data-kind={businessKind(symbol,sector)} aria-label="Price now" title={now===null?undefined:status}>
  <div><h1>{label}{label!==symbol&&<span> {symbol}</span>}</h1><p><strong>{price===null?"Unavailable":"$"+chartPrice(price)}</strong>{change!==null&&Number.isFinite(change)&&<b>{change>0?"+":change<0?"−":""}{Math.abs(change).toFixed(1)}% {since}</b>}</p>{session==="regular"&&price!==null&&<small>{regularSource}{change===null&&" · Change unavailable"}</small>}</div>
  <div><p><b>{now===null?"Checking New York":words[session]}</b>{done!==null&&until!==null&&<span>Closes {clock(until)}</span>}</p>
   {done!==null&&<div className="chart-price-session" role="progressbar" aria-label="Regular session elapsed" aria-valuenow={Math.round(done)}><i style={{width:done+"%"}}/></div>}
   {bidAsk?<p title={bidAsk.source}><span>Buyers offer <b>{chartPrice(bidAsk.bid)}</b></span><span>Sellers ask <b>{chartPrice(bidAsk.ask)}</b></span></p>:<p>Buy and sell offers unavailable</p>}</div>
  <WatchlistButton symbol={symbol} icon/>
 </section>;
}
