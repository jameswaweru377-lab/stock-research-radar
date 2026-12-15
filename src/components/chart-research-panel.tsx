"use client";
import Link from "next/link";
import { memo,useState } from "react";
import { CompanyLogo } from "./company-logo";
import { ChartCommandIcon } from "./chart-command-icon";
import { BeforeYouBuy } from "./confirmed-risk-observations";
import { useSymbolResearch, symbolIdentity, displayPrice,movement,signedValue,compactNumber,PerformanceChips } from "./symbol-research";
import {StockCopilot} from "./copilot/report-card";
import {ChartTerm} from "./copilot/glossary";
import {CalmPrice} from "./calm-price";
import {useCalmFields} from "./use-calm-fields";
import type { DisplayQuote } from "../lib/market/display-quote";
import { type CryptoQuote } from "../lib/market/crypto-market";
import { toggleWatchlist } from "../lib/use-watchlist";
import { normalizeSymbol } from "../lib/data/symbol";
import { marketSessionState } from "../lib/studio/market-session";

export const chartPanels = [
 ["watchlist", "Watchlist", "symbols"],
 ["details", "Details", "info"],
 ["risk", "Before you buy", "risk"],
 ["copilot", "Stock Copilot", "copilot"],
 ["performance", "Performance", "indicator"],
] as const;
export type ChartPanel = typeof chartPanels[number][0];

export const indexSymbols=["SPY","QQQ","DIA","IWM"] as const;
export const watchPageSize=10;
export function visibleWatchSymbols(_symbol:string,watchlist:readonly string[],page:number){
 return watchlist.slice(page*watchPageSize,(page+1)*watchPageSize);
}
export function WatchQuotePrice({quote,loading}:{quote?:DisplayQuote;loading:boolean}){
 return <CalmPrice price={quote?.price} asOf={quote?.date} loading={loading}/>;
}
const WatchRow=memo(function WatchRow({symbol,active,price,date,change,percent,loading}:{symbol:string;active:boolean;price?:number;date?:string;change?:number|null;percent?:number|null;loading:boolean}){
 const value=useCalmFields({price,date,change,percent});
 return <Link href={"/chart/"+encodeURIComponent(symbol)} prefetch={false} className="radar-panel-watch-row" aria-current={active?"page":undefined}><span><CompanyLogo symbol={symbol} size={18}/><b>{symbol}</b></span><CalmPrice price={value.price} asOf={value.date} loading={loading}/><span data-move={movement(value.change)}>{signedValue(value.change)}</span><span data-move={movement(value.percent)}>{signedValue(value.percent,"%")}</span></Link>;
});
export function ChartResearchPanel({panel,symbol,watchlist,page,setPage,quotes,watchQuoteStatus="ready",onClose,width,setWidth,now,cryptoDetails,cryptoRisk,cryptoPerformance,stockResearch,stockBidAsk,forming,chartPriceNow}:{
 panel:ChartPanel;symbol:string;watchlist:readonly string[];page:number;setPage:(n:number)=>void;quotes:Record<string,DisplayQuote>;watchQuoteStatus?:"ready"|"loading"|"unavailable";onClose:()=>void;width:number;setWidth:(n:number)=>void;cryptoQuotes?:readonly CryptoQuote[];now:number;cryptoDetails?:React.ReactNode;cryptoRisk?:React.ReactNode;cryptoPerformance?:React.ReactNode;stockResearch?:React.ReactNode;chartPriceNow?:number;forming?:import("../lib/market/forming-minute").FormingMinute|null;stockBidAsk?:{bid:number;ask:number;asOf:string}|null;
}){
 const [add,setAdd]=useState(""),[message,setMessage]=useState("");
 const crypto=symbol.includes("/");
 const detail=useSymbolResearch(symbol,!crypto&&(panel==="details"||panel==="performance"),quotes[symbol]?.date);
 const quote=quotes[symbol],identity=symbolIdentity(symbol,detail?.sec);
 const heading=chartPanels.find(([key])=>key===panel)?.[1];
 const state=marketSessionState(new Date(now));
 const status=state==="closed"?"Market closed":state==="regular"?"Live session":state==="pre-market"?"Pre-market":state==="after-hours"?"After-hours":"Night session";
 const day=detail?.bars.at(-1);
 const range=quote&&day?.timestamp.slice(0,10)===quote.date&&day.high>=day.low&&day.low>0?day:null;
 const marker=range&&quote?(range.high===range.low?50:Math.max(0,Math.min(100,100*(quote.price-range.low)/(range.high-range.low)))):null;
 const currentList=visibleWatchSymbols(symbol,watchlist,page);
 const row=(s:string)=>{const q=quotes[s];return <WatchRow key={s} symbol={s} active={s===symbol} price={q?.price} date={q?.date} change={q?.change} percent={q?.changePercent} loading={watchQuoteStatus==="loading"}/>;};
 const stable=useCalmFields({price:chartPriceNow??quote?.price,bid:stockBidAsk?.bid,ask:stockBidAsk?.ask,asOf:stockBidAsk?.asOf,change:quote?.change,percent:quote?.changePercent});

 return <aside className="radar-research-widget" data-panel-kind={panel} id="chart-side-panel" aria-label={heading} style={{width}}>
   <div className="radar-widget-width-handle" role="separator" aria-label="Resize chart panel" aria-orientation="vertical" tabIndex={0} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setWidth(Math.max(260,Math.min(480,width+(e.key==="ArrowLeft"?10:-10))));}}} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))setWidth(Math.max(260,Math.min(480,window.innerWidth-e.clientX-45)));}}/>
   <header className="radar-active-panel-header"><h2>{heading}</h2><button onClick={onClose} aria-label="Close panel">×</button></header>
   {panel==="watchlist"&&<div className="radar-widget-watch">
    <header><span className="chart-watch-count">{watchlist.length?`${page*watchPageSize+1}–${Math.min((page+1)*watchPageSize,watchlist.length)} of ${watchlist.length}`:"No saved symbols"}</span><div><details><summary title="Add stock to watchlist" aria-label="Add stock to watchlist">＋</summary><form onSubmit={async e=>{e.preventDefault();const s=normalizeSymbol(add);if(!s){setMessage("Enter a valid stock ticker.");return;}if(watchlist.includes(s)){setMessage("Already in watchlist.");return;}setMessage(await toggleWatchlist(s)||"Added to watchlist.");setAdd("");}}><label>Stock ticker <input value={add} onChange={e=>setAdd(e.target.value)} maxLength={15}/></label><button type="submit">Add</button><small role="status">{message}</small></form></details><Link href="/watchlist" title="Manage watchlist" aria-label="Manage watchlist"><ChartCommandIcon name="layout"/></Link></div></header>
    <div className="radar-widget-watch-scroll" aria-busy={watchQuoteStatus==="loading"}><div className="radar-panel-watch-row radar-watch-col-head"><span>Symbol</span><span>Last</span><span>Chg</span><span>Chg%</span></div>
     {watchQuoteStatus==="unavailable"&&<p className="muted radar-watch-error" role="status">Quote refresh unavailable. Saved session values remain labelled by date.</p>}
     {currentList.length?currentList.map(row):<p className="muted">No saved symbols</p>}
     {watchlist.length>watchPageSize&&<div className="radar-widget-pages"><button aria-label="Previous watchlist page" disabled={page===0} onClick={()=>setPage(page-1)}>‹</button><span>Page {page+1} of {Math.ceil(watchlist.length/watchPageSize)}</span><button aria-label="Next watchlist page" disabled={(page+1)*watchPageSize>=watchlist.length} onClick={()=>setPage(page+1)}>›</button></div>}
    </div>
   </div>}
   {panel==="details"&&<div className="radar-widget-detail-body">
    {crypto?cryptoDetails:<>
     <section className="chart-detail-card chart-detail-identity">
      <div className="radar-widget-symbol"><CompanyLogo symbol={symbol} size={36}/><div><strong>{symbol}</strong><p>{identity.name}{identity.exchange?" · "+identity.exchange:""}</p></div></div>
      {(identity.sector||identity.industry)&&<p className="chart-detail-sector"><Link href={"/market-analysis?q="+encodeURIComponent(identity.sector??identity.industry??"")}>{identity.sector??identity.industry}</Link>{identity.sector&&identity.industry?" · "+identity.industry:""}</p>}
      <div className="radar-widget-price"><strong><CalmPrice price={stable.price}/></strong><span>USD</span></div>
      <p className="chart-detail-source">{forming?"Provisional IEX "+forming.kind:chartPriceNow!==undefined?"Last observed chart candle":quote?"Completed SIP session "+quote.date:"SIP quote unavailable"} <span title={forming?"Provisional observation at "+new Date(forming.asOf).toISOString():chartPriceNow!==undefined?"Last chart candle":quote?"Completed SIP session "+quote.date:"SIP quote unavailable"} aria-label="Price source">ⓘ</span></p>
      {stable.change!=null&&<div className="chart-detail-change"><span>Completed session change</span><strong data-move={movement(stable.change)}>{signedValue(stable.change)} ({signedValue(stable.percent,"%")})</strong></div>}
     </section>
     <section className="chart-detail-card"><h3>Quote data</h3><dl className="chart-detail-facts">
       <dt>Bid × Ask</dt><dd title={stockBidAsk?"Latest observed Alpaca quote at "+stockBidAsk.asOf:"Quote unavailable"}>{stable.bid!==undefined&&stable.ask!==undefined?displayPrice(stable.bid)+" × "+displayPrice(stable.ask)+(stockBidAsk?"":" (last observed)"):"Unavailable"}</dd>
       <dt><ChartTerm term="Spread"/></dt><dd>{stable.bid!==undefined&&stable.ask!==undefined?displayPrice(stable.ask-stable.bid):"Unavailable"}</dd>
       <dt>Session volume</dt><dd>{quote?compactNumber(quote.volume):"Unavailable"}</dd>
      </dl><p className="chart-detail-source">{stockBidAsk?"Quote observed "+stockBidAsk.asOf:"Quote unavailable"}{quote?" · SIP volume: "+quote.date:""}</p></section>
     <section className="chart-detail-card" title="Completed split-adjusted SIP daily range"><h3>Day range ⓘ</h3>{range&&marker!==null?<><div className="chart-detail-range" role="img" aria-label={"Day range "+displayPrice(range.low)+" to "+displayPrice(range.high)+", close "+displayPrice(quote?.price)}><span style={{width:marker+"%"}}/><i style={{left:marker+"%"}}/></div><div className="chart-detail-range-labels"><span>{displayPrice(range.low)}</span><span>{displayPrice(range.high)}</span></div></>:<p className="chart-detail-source">Unavailable</p>}</section>
    </>}
   </div>}
   {panel==="risk"&&<div className="radar-widget-detail-body">{crypto?cryptoRisk:<BeforeYouBuy symbol={symbol}/>}</div>}
   {panel==="copilot"&&<div className="radar-widget-detail-body">
    {crypto?<p className="muted">Stock Copilot covers US stocks.</p>:<StockCopilot symbol={symbol} compact/>}
    {stockResearch}
   </div>}
   {panel==="performance"&&<div className="radar-widget-detail-body">
    {crypto?cryptoPerformance:detail?.bars.length?<PerformanceChips bars={detail.bars} source={detail.source}/>:<p className="muted">SIP daily performance unavailable.</p>}
   </div>}
 </aside>;
}
