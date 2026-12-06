"use client";
import Link from "next/link";
import { useEffect,useState } from "react";
import { CompanyLogo } from "./company-logo";
import { ChartCommandIcon } from "./chart-command-icon";
import { BeforeYouBuy } from "./confirmed-risk-observations";
import { useSymbolResearch, symbolIdentity, displayPrice,movement,signedValue,compactNumber,SymbolFacts,symbolFacts,PerformanceChips,UpcomingEarnings } from "./symbol-research";
import type { DisplayQuote } from "../lib/market/display-quote";
import { cryptoPairs,cryptoChartHref,cryptoObservationStatus,type CryptoQuote } from "../lib/market/crypto-market";
import { toggleWatchlist } from "../lib/use-watchlist";
import { normalizeSymbol } from "../lib/data/symbol";
import { marketSessionState } from "../lib/studio/market-session";

export const indexSymbols=["SPY","QQQ","DIA","IWM"] as const;
export const watchPageSize=24;
export function visibleWatchSymbols(symbol:string,watchlist:readonly string[],page:number){
 return [...new Set([...(symbol.includes("/")?[]:[symbol]),...indexSymbols,...watchlist.slice(page*watchPageSize,(page+1)*watchPageSize)])];
}
function usePanelCrypto(external:readonly CryptoQuote[]|undefined) {
 const [quotes,setQuotes]=useState<readonly CryptoQuote[]>([]);
 useEffect(()=>{
  if(external!==undefined)return;
  const controller=new AbortController();let pending=false,last=0;
  async function refresh(){if(pending||document.visibilityState!=="visible"||Date.now()-last<60_000)return;pending=true;last=Date.now();try{
   const res=await fetch("/api/crypto/market?view=quotes",{signal:controller.signal,cache:"no-store"}),data=await res.json();if(res.ok&&Array.isArray(data.quotes)&&!controller.signal.aborted)setQuotes(data.quotes);
  }catch{}finally{pending=false;}}
  void refresh();const timer=window.setInterval(refresh,60_000);document.addEventListener("visibilitychange",refresh);
  return()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};
 },[external]);
 return external??quotes;
}
export function ChartResearchPanel({symbol,watchlist,page,setPage,quotes,onClose,width,setWidth,cryptoQuotes,now,cryptoDetails}:{
 symbol:string;watchlist:readonly string[];page:number;setPage:(n:number)=>void;quotes:Record<string,DisplayQuote>;onClose:()=>void;width:number;setWidth:(n:number)=>void;cryptoQuotes?:readonly CryptoQuote[];now:number;cryptoDetails?:React.ReactNode;
}){
 const [split,setSplit]=useState(48),[watchOpen,setWatchOpen]=useState(true),[detailOpen,setDetailOpen]=useState(true),[add,setAdd]=useState(""),[message,setMessage]=useState("");
 useEffect(()=>{const id=requestAnimationFrame(()=>{try{const v=Number(localStorage.getItem("radar.chart.panel.split"));if(v>=20&&v<=80)setSplit(v);}catch{}});return()=>cancelAnimationFrame(id);},[]);
 const crypto=symbol.includes("/");
 const detail=useSymbolResearch(symbol,!crypto&&detailOpen);
 const activeCrypto=usePanelCrypto(cryptoQuotes),quote=quotes[symbol],identity=symbolIdentity(symbol,detail?.sec);
 const state=marketSessionState(new Date(now));
 const status=state==="closed"?"Market closed":state==="regular"?"Live session":state==="pre-market"?"Pre-market":state==="after-hours"?"After-hours":"Night session";
 const average=detail?.bars.length&&detail.bars.length>=31?detail.bars.slice(-31,-1).reduce((sum,b)=>sum+b.volume,0)/30:null;
 const currentList=watchlist.slice(page*watchPageSize,(page+1)*watchPageSize).filter(s=>!indexSymbols.includes(s as typeof indexSymbols[number]));
 const row=(s:string)=>{const q=quotes[s];return <Link key={s} href={"/chart/"+encodeURIComponent(s)} prefetch={false} className="radar-panel-watch-row" aria-current={s===symbol?"page":undefined}><span><CompanyLogo symbol={s} size={18}/><b>{s}</b></span><span title={q?"SIP session "+q.date:"Unavailable"}>{q?displayPrice(q.price):"—"}</span><span data-move={movement(q?.change)}>{signedValue(q?.change)}</span><span data-move={movement(q?.changePercent)}>{signedValue(q?.changePercent,"%")}</span></Link>;};
 return <aside className="radar-research-widget" aria-label="Watchlist and symbol details" style={{width}}>
   <div className="radar-widget-width-handle" role="separator" aria-label="Resize details panel" aria-orientation="vertical" tabIndex={0} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setWidth(Math.max(260,Math.min(480,width+(e.key==="ArrowLeft"?10:-10))));}}} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))setWidth(Math.max(260,Math.min(480,window.innerWidth-e.clientX-45)));}}/>
   <div className="radar-widget-watch" style={{flexBasis:watchOpen?(detailOpen?split+"%":"100%"):"38px",flexGrow:watchOpen&&!detailOpen?1:0}}>
    <header><button onClick={()=>setWatchOpen(v=>!v)} aria-expanded={watchOpen}>Watchlist {watchOpen?"⌄":"›"}</button><div><details><summary title="Add stock to watchlist" aria-label="Add stock to watchlist">＋</summary><form onSubmit={e=>{e.preventDefault();const s=normalizeSymbol(add);if(!s){setMessage("Enter a valid stock ticker.");return;}if(watchlist.includes(s)){setMessage("Already in watchlist.");return;}setMessage(toggleWatchlist(s)||"Added to watchlist.");setAdd("");}}><label>Stock ticker <input value={add} onChange={e=>setAdd(e.target.value)} maxLength={15}/></label><button type="submit">Add</button><small role="status">{message}</small></form></details><Link href="/watchlist" title="Manage watchlist" aria-label="Manage watchlist"><ChartCommandIcon name="layout"/></Link><button onClick={onClose} title="Close panel" aria-label="Close panel">×</button></div></header>
    {watchOpen&&<div className="radar-widget-watch-scroll"><div className="radar-panel-watch-row radar-watch-col-head"><span>Symbol</span><span>Last</span><span>Chg</span><span>Chg%</span></div>
     <details open><summary>INDICES</summary>{indexSymbols.map(row)}</details>
     <details open><summary>STOCKS</summary>{[...new Set([...(crypto||indexSymbols.includes(symbol as typeof indexSymbols[number])?[]:[symbol]),...currentList])].map(row)}
      {watchlist.length>watchPageSize&&<div className="radar-widget-pages"><button disabled={page===0} onClick={()=>setPage(page-1)}>‹</button><span>{page+1}/{Math.ceil(watchlist.length/watchPageSize)}</span><button disabled={(page+1)*watchPageSize>=watchlist.length} onClick={()=>setPage(page+1)}>›</button></div>}
     </details>
     <details open><summary>CRYPTO</summary>{cryptoPairs.map(p=>{const q=activeCrypto.find(row=>row.symbol===p.symbol),fresh=q&&cryptoObservationStatus(q.asOf,now)==="current";const change=fresh?q.changePercent:null;const delta=q&&change!=null&&change>-100?q.midpoint-q.midpoint/(1+change/100):null;return <Link key={p.symbol} className="radar-panel-watch-row" href={cryptoChartHref(p.symbol)} prefetch={false} aria-current={p.symbol===symbol?"page":undefined}><span><span className="radar-mini-crypto">{p.symbol==="BTC/USD"?"₿":p.symbol.slice(0,1)}</span><b>{p.symbol.split("/")[0]}</b></span><span title={q&&!fresh?"Stale crypto quote":undefined}>{q?displayPrice(q.midpoint):"—"}</span><span data-move={movement(delta)}>{signedValue(delta)}</span><span data-move={movement(change)}>{signedValue(change,"%")}</span></Link>;})}</details>
    </div>}
   </div>
   {watchOpen&&detailOpen&&<div role="separator" aria-label="Resize watchlist and details" aria-orientation="horizontal" tabIndex={0} className="radar-widget-divider" onKeyDown={e=>{if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();const next=Math.max(20,Math.min(80,split+(e.key==="ArrowDown"?3:-3)));setSplit(next);try{localStorage.setItem("radar.chart.panel.split",String(next));}catch{}}}} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;const bounds=e.currentTarget.parentElement!.getBoundingClientRect(),next=Math.max(20,Math.min(80,(e.clientY-bounds.top)/bounds.height*100));setSplit(next);try{localStorage.setItem("radar.chart.panel.split",String(next));}catch{}}}/>}
   <div className="radar-widget-detail" data-expanded={detailOpen}>
    <header><button aria-expanded={detailOpen} onClick={()=>setDetailOpen(v=>!v)}>Details {detailOpen?"⌄":"›"}</button><Link href={crypto?"/crypto/"+symbol.replace("/","-"):"/stocks/"+encodeURIComponent(symbol)} title="Open symbol overview" aria-label="Open symbol overview">↗</Link></header>
    {detailOpen&&<div className="radar-widget-detail-body">
    {crypto?cryptoDetails:<><div className="radar-widget-symbol"><CompanyLogo symbol={symbol} size={24}/><strong>{symbol}</strong></div>
     <p>{identity.name}{identity.exchange?" · "+identity.exchange:""}</p>
     {(identity.sector||identity.industry)&&<p className="muted"><Link href={"/market-analysis?q="+encodeURIComponent(identity.sector??identity.industry??"")}>{identity.sector??identity.industry}</Link>{identity.sector&&identity.industry?" · "+identity.industry:""}</p>}
     <div className="radar-widget-price"><strong>{quote?displayPrice(quote.price):"Unavailable"}</strong><span>USD</span>{quote&&<span data-move={movement(quote.change)}>{signedValue(quote.change)} {signedValue(quote.changePercent,"%")}</span>}</div>
     <p className="muted">{status}<br/>{quote?"Completed SIP session "+quote.date:"SIP quote unavailable"}</p>
     {quote&&<SymbolFacts facts={[{label:"Volume",value:compactNumber(quote.volume)},...(average!=null?[{label:"Avg volume (30D)",value:compactNumber(average)}]:[])]}/>}
     <BeforeYouBuy symbol={symbol}/>
     <section><h3>Key stats</h3><UpcomingEarnings symbol={symbol}/><SymbolFacts facts={symbolFacts(detail?.sec,quote)}/></section>
     {!!detail?.bars.length&&<section><h3>Performance</h3><PerformanceChips bars={detail.bars} source={detail.source}/></section>}
     {identity.cik&&<section><h3>Profile</h3><SymbolFacts facts={[{label:"SEC CIK",value:identity.cik}]}/></section>}
    </>}
    </div>}
   </div>
 </aside>;
}
