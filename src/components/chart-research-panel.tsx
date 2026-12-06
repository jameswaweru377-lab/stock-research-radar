"use client";
import Link from "next/link";
import { memo,useEffect,useState } from "react";
import { CompanyLogo } from "./company-logo";
import { ChartCommandIcon } from "./chart-command-icon";
import { BeforeYouBuy } from "./confirmed-risk-observations";
import { useSymbolResearch, symbolIdentity, displayPrice,movement,signedValue,compactNumber,SymbolFacts,symbolFacts,PerformanceChips,UpcomingEarnings } from "./symbol-research";
import {StockCopilot} from "./copilot/report-card";
import {ChartTerm} from "./copilot/glossary";
import {CalmPrice} from "./calm-price";
import {useCalmFields} from "./use-calm-fields";
import type { DisplayQuote } from "../lib/market/display-quote";
import { type CryptoQuote } from "../lib/market/crypto-market";
import { toggleWatchlist } from "../lib/use-watchlist";
import { normalizeSymbol } from "../lib/data/symbol";
import { marketSessionState } from "../lib/studio/market-session";

export const indexSymbols=["SPY","QQQ","DIA","IWM"] as const;
export const watchPageSize=24;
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
export function ChartResearchPanel({symbol,watchlist,page,setPage,quotes,watchQuoteStatus="ready",onClose,width,setWidth,now,cryptoDetails,stockResearch,stockBidAsk,forming,chartPriceNow}:{
 symbol:string;watchlist:readonly string[];page:number;setPage:(n:number)=>void;quotes:Record<string,DisplayQuote>;watchQuoteStatus?:"ready"|"loading"|"unavailable";onClose:()=>void;width:number;setWidth:(n:number)=>void;cryptoQuotes?:readonly CryptoQuote[];now:number;cryptoDetails?:React.ReactNode;stockResearch?:React.ReactNode;chartPriceNow?:number;forming?:import("../lib/market/forming-minute").FormingMinute|null;stockBidAsk?:{bid:number;ask:number;asOf:string}|null;
}){
 const [split,setSplit]=useState(48),[watchOpen,setWatchOpen]=useState(false),[detailOpen,setDetailOpen]=useState(true),[add,setAdd]=useState(""),[message,setMessage]=useState("");
 useEffect(()=>{const id=requestAnimationFrame(()=>{try{const v=Number(localStorage.getItem("radar.chart.panel.split"));if(v>=20&&v<=80)setSplit(v);setWatchOpen(localStorage.getItem("radar.chart.watch.open")==="true");}catch{}});return()=>cancelAnimationFrame(id);},[]);
 const crypto=symbol.includes("/");
 const detail=useSymbolResearch(symbol,!crypto&&detailOpen,quotes[symbol]?.date);
 const quote=quotes[symbol],identity=symbolIdentity(symbol,detail?.sec),facts=symbolFacts(detail?.sec,quote);
 const state=marketSessionState(new Date(now));
 const status=state==="closed"?"Market closed":state==="regular"?"Live session":state==="pre-market"?"Pre-market":state==="after-hours"?"After-hours":"Night session";
 const day=detail?.bars.at(-1);
 const range=quote&&day?.timestamp.slice(0,10)===quote.date&&day.high>=day.low&&day.low>0?day:null;
 const marker=range&&quote?(range.high===range.low?50:Math.max(0,Math.min(100,100*(quote.price-range.low)/(range.high-range.low)))):null;
 const currentList=watchlist.slice(page*watchPageSize,(page+1)*watchPageSize);
 const row=(s:string)=>{const q=quotes[s];return <WatchRow key={s} symbol={s} active={s===symbol} price={q?.price} date={q?.date} change={q?.change} percent={q?.changePercent} loading={watchQuoteStatus==="loading"}/>;};
 const stable=useCalmFields({price:chartPriceNow??quote?.price,bid:stockBidAsk?.bid,ask:stockBidAsk?.ask,asOf:stockBidAsk?.asOf,change:quote?.change,percent:quote?.changePercent});

 return <aside className="radar-research-widget" aria-label="Watchlist and symbol details" style={{width}}>
   <div className="radar-widget-width-handle" role="separator" aria-label="Resize details panel" aria-orientation="vertical" tabIndex={0} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setWidth(Math.max(260,Math.min(480,width+(e.key==="ArrowLeft"?10:-10))));}}} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))setWidth(Math.max(260,Math.min(480,window.innerWidth-e.clientX-45)));}}/>
   <div className="radar-widget-watch" style={{flexBasis:watchOpen?(detailOpen?split+"%":"100%"):"38px",flexGrow:watchOpen&&!detailOpen?1:0}}>
    <header><button onClick={()=>{setWatchOpen(!watchOpen);try{localStorage.setItem("radar.chart.watch.open",String(!watchOpen));}catch{}}} aria-expanded={watchOpen}>Watchlist {watchOpen?"⌄":"›"}</button><div><details><summary title="Add stock to watchlist" aria-label="Add stock to watchlist">＋</summary><form onSubmit={async e=>{e.preventDefault();const s=normalizeSymbol(add);if(!s){setMessage("Enter a valid stock ticker.");return;}if(watchlist.includes(s)){setMessage("Already in watchlist.");return;}setMessage(await toggleWatchlist(s)||"Added to watchlist.");setAdd("");}}><label>Stock ticker <input value={add} onChange={e=>setAdd(e.target.value)} maxLength={15}/></label><button type="submit">Add</button><small role="status">{message}</small></form></details><Link href="/watchlist" title="Manage watchlist" aria-label="Manage watchlist"><ChartCommandIcon name="layout"/></Link><button onClick={onClose} title="Close panel" aria-label="Close panel">×</button></div></header>
    {watchOpen&&<div className="radar-widget-watch-scroll" aria-busy={watchQuoteStatus==="loading"}><div className="radar-panel-watch-row radar-watch-col-head"><span>Symbol</span><span>Last</span><span>Chg</span><span>Chg%</span></div>
     {watchQuoteStatus==="unavailable"&&<p className="muted radar-watch-error" role="status">Quote refresh unavailable. Saved session values remain labelled by date.</p>}
     {currentList.length?currentList.map(row):<p className="muted">No saved symbols</p>}
     {watchlist.length>watchPageSize&&<div className="radar-widget-pages"><button disabled={page===0} onClick={()=>setPage(page-1)}>‹</button><span>{page+1}/{Math.ceil(watchlist.length/watchPageSize)}</span><button disabled={(page+1)*watchPageSize>=watchlist.length} onClick={()=>setPage(page+1)}>›</button></div>}
    </div>}
   </div>
   {watchOpen&&detailOpen&&<div role="separator" aria-label="Resize watchlist and details" aria-orientation="horizontal" tabIndex={0} className="radar-widget-divider" onKeyDown={e=>{if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();const next=Math.max(20,Math.min(80,split+(e.key==="ArrowDown"?3:-3)));setSplit(next);try{localStorage.setItem("radar.chart.panel.split",String(next));}catch{}}}} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;const bounds=e.currentTarget.parentElement!.getBoundingClientRect(),next=Math.max(20,Math.min(80,(e.clientY-bounds.top)/bounds.height*100));setSplit(next);try{localStorage.setItem("radar.chart.panel.split",String(next));}catch{}}}/>}
   <div className="radar-widget-detail" data-expanded={detailOpen}>
    <header><button aria-expanded={detailOpen} onClick={()=>setDetailOpen(v=>!v)}>Details {detailOpen?"⌄":"›"}</button><Link href={crypto?"/crypto/"+symbol.replace("/","-"):"/stocks/"+encodeURIComponent(symbol)} title="Open symbol overview" aria-label="Open symbol overview">↗</Link></header>
    {detailOpen&&<div className="radar-widget-detail-body">
    {crypto?<>{cryptoDetails}<p className="muted">Co-pilot: US stocks only</p></>:<><div className="radar-widget-symbol"><CompanyLogo symbol={symbol} size={24}/><strong>{symbol}</strong></div>
     <p>{identity.name}{identity.exchange?" · "+identity.exchange:""}</p>
     {(identity.sector||identity.industry)&&<p className="muted"><Link href={"/market-analysis?q="+encodeURIComponent(identity.sector??identity.industry??"")}>{identity.sector??identity.industry}</Link>{identity.sector&&identity.industry?" · "+identity.industry:""}</p>}
     <div className="radar-widget-price"><strong><CalmPrice price={stable.price}/></strong><span>USD</span>{stable.change!=null&&<span data-move={movement(stable.change)}>{signedValue(stable.change)} {signedValue(stable.percent,"%")}</span>}</div>
     <p className="muted">{forming?"Provisional IEX "+forming.kind:chartPriceNow!==undefined?"Last observed chart candle":status} <span title={forming?"Provisional observation at "+new Date(forming.asOf).toISOString():chartPriceNow!==undefined?"Last chart candle":quote?"Completed SIP session "+quote.date:"SIP quote unavailable"} aria-label="Price source">ⓘ</span></p>
     <p className="tabular-nums" title={stockBidAsk?"Latest observed Alpaca quote at "+stockBidAsk.asOf:"Quote unavailable"}>Bid × Ask · <ChartTerm term="Spread"/>: {stable.bid!==undefined&&stable.ask!==undefined?displayPrice(stable.bid)+" × "+displayPrice(stable.ask)+" · "+displayPrice(stable.ask-stable.bid)+(stockBidAsk?"":" (last observed)"):"Unavailable"}</p>
     <p>Volume: {quote?compactNumber(quote.volume):"Unavailable"}</p>
     <div title="Completed split-adjusted SIP daily range"><span>Day range ⓘ</span>{range&&marker!==null?<><div role="img" aria-label={"Day range "+displayPrice(range.low)+" to "+displayPrice(range.high)+", close "+displayPrice(quote?.price)} style={{position:"relative",height:5,background:"var(--line)",margin:"8px 0"}}><span style={{position:"absolute",height:11,width:3,top:-3,background:"var(--ink)",left:marker+"%"}}/></div><div style={{display:"flex",justifyContent:"space-between"}}><span>{displayPrice(range.low)}</span><span>{displayPrice(range.high)}</span></div></>:<p>Unavailable</p>}</div>
     <BeforeYouBuy symbol={symbol}/>
     <details className="radar-copilot-mount"><summary>Stock co-pilot</summary><StockCopilot symbol={symbol}/></details>
     {!!facts.length&&<section><h3>Key stats</h3><SymbolFacts facts={facts}/></section>}
     <UpcomingEarnings symbol={symbol}/>
     {!!detail?.bars.length&&<section><h3>Performance</h3><PerformanceChips bars={detail.bars} source={detail.source}/></section>}
     {stockResearch}{identity.cik&&<section><h3>Profile</h3><SymbolFacts facts={[{label:"SEC CIK",value:identity.cik}]}/></section>}
    </>}
    </div>}
   </div>
 </aside>;
}
