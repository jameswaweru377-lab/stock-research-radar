"use client";
import Link from "next/link";
import {CompanyLogo} from "./company-logo";
import {useRouter} from "next/navigation";
import {useEffect,useId,useState} from "react";
import {readWatchlist} from "../lib/watchlist-storage";
import {researchProfiles} from "../lib/data/seed";
import {normalizeSymbol} from "../lib/data/symbol";
import {cryptoPairs,cryptoChartHref,cryptoObservationStatus,type CryptoQuote} from "../lib/market/crypto-market";
import {currentSessionQuote} from "../lib/market/session-quote";
import {marketSessionOpen} from "../lib/studio/market-session";
import {chartPrice} from "../lib/market/chart-viewport";

export const chartCompanyName=(symbol:string)=>researchProfiles.find(p=>p.symbol===symbol)?.name??cryptoPairs.find(p=>p.symbol===symbol)?.name??symbol;
export function ChartSymbolSearch({symbol,compact=false}:{symbol:string;compact?:boolean}){
 const router=useRouter(),id=useId();
 const [query,setQuery]=useState(""),[error,setError]=useState("");
 const submit=()=>{
  const text=query.trim().toUpperCase(),pair=cryptoPairs.find(p=>p.symbol===text||p.symbol.replace("/","-")===text);
  if(pair){router.push(cryptoChartHref(pair.symbol));return;}
  if(normalizeSymbol(text)){router.push("/chart/"+encodeURIComponent(text));return;}
  setError("Enter a stock ticker or supported crypto pair.");
 };
 return <form onSubmit={e=>{e.preventDefault();submit();}} className={"radar-symbol-search"+(compact?" radar-symbol-search-compact":"")}>
   <label className="sr-only" htmlFor={id}>Open symbol</label><div>{compact&&<CompanyLogo symbol={symbol} size={18}/>}<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4 4"/></svg><input id={id} value={query} onChange={e=>{setQuery(e.target.value);setError("");}} placeholder={compact?symbol:"Find a symbol"} maxLength={20}/><button type="submit" aria-label="Open entered symbol" title="Open symbol">↗</button></div>
   {error&&<p role="status">{error}</p>}
 </form>;
}

let stockCache:{key:string;rows:Record<string,unknown>;checkedAt:number}|null=null;
let cryptoCache:{rows:CryptoQuote[];checkedAt:number}|null=null;
type WatchRow={price:number;asOf:string;change:number|null;dated:boolean};
// Closed sessions may display a dated observation, never an old move labeled as today's.
export function chartStockWatchRow(value:unknown,symbol:string,now:Date):WatchRow|null{
 if(!value||typeof value!=="object")return null;
 const q=value as Record<string,unknown>;
 if(q.symbol!==symbol||typeof q.price!=="number"||!Number.isFinite(q.price)||q.price<=0||typeof q.asOf!=="string")return null;
 const stamp=Date.parse(q.asOf);if(!Number.isFinite(stamp)||stamp>now.valueOf())return null;
 const open=marketSessionOpen(now),current=currentSessionQuote(q,symbol,now);
 const live=current?.status==="current"&&current.session==="regular"&&current.feed==="iex"&&current.priceKind==="last-trade";
 const historical=!open?currentSessionQuote(q,symbol,new Date(stamp)):null;
 return {price:q.price,asOf:q.asOf,change:(live?current:historical)?.changePercent??null,dated:!live};
}
function quoteText(t:string){return new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(t))+" EAT";}
function QuoteCells({row}:{row:WatchRow|null}){return <><span className="radar-watch-price" title={row?"Observed "+quoteText(row.asOf):"Price unavailable"}>{row?chartPrice(row.price):"—"}{row?.dated&&<small>{new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short"}).format(new Date(row.asOf))}</small>}</span><span className="radar-watch-change" data-move={row?.change==null?undefined:row.change>0?"up":row.change<0?"down":undefined} title={row?.change==null?"Comparable session change unavailable":row.dated?"Observed session change at "+quoteText(row.asOf):"Current session change"}>{row?.change==null?"—":(row.change>0?"+":"")+row.change.toFixed(2)+"%"}</span></>;}
export function ChartSymbolPanel({symbol,onClose,cryptoQuotes,quoteNow}:{symbol:string;onClose:()=>void;cryptoQuotes?:readonly CryptoQuote[];quoteNow?:number}){
 const [watchlist,setWatchlist]=useState<string[]|null>(null),[stockQuotes,setStockQuotes]=useState<{key:string;rows:Record<string,unknown>}|null>(null),[otherCrypto,setOtherCrypto]=useState<CryptoQuote[]>([]),[now,setNow]=useState(()=>Date.now());
 useEffect(()=>{const refresh=()=>setWatchlist(readWatchlist());const frame=requestAnimationFrame(refresh);window.addEventListener("storage",refresh);return()=>{cancelAnimationFrame(frame);window.removeEventListener("storage",refresh);};},[]);
 const stocks=[...new Set([...(symbol.includes("/")?[]:[symbol]),...(watchlist??[])])];
 const key=watchlist===null?"":stocks.filter(s=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(s)).slice(0,30).join(",");
 useEffect(()=>{
  if(!key)return;const controller=new AbortController();let pending=false,last=0;
  async function check(){if(document.visibilityState!=="visible"||pending||controller.signal.aborted)return;const stamp=Date.now();setNow(stamp);if(stockCache?.key===key&&stamp-stockCache.checkedAt<60_000){setStockQuotes({key,rows:stockCache.rows});last=stockCache.checkedAt;return;}if(last&&(!marketSessionOpen(new Date(stamp))||stamp-last<60_000))return;last=stamp;pending=true;
   try{const res=await fetch("/api/market/quotes?symbols="+encodeURIComponent(key),{signal:controller.signal,cache:"no-store"});const data=await res.json();if(!controller.signal.aborted&&res.ok&&data.status==="ok"&&data.source==="Alpaca IEX"&&data.quotes&&typeof data.quotes==="object"){stockCache={key,rows:data.quotes,checkedAt:stamp};setStockQuotes({key,rows:data.quotes});}}catch{}finally{pending=false;}}
  void check();const timer=window.setInterval(check,60_000);document.addEventListener("visibilitychange",check);return()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",check);};
 },[key]);
 const ownCrypto=cryptoQuotes!==undefined;
 useEffect(()=>{if(ownCrypto)return;const controller=new AbortController();let pending=false,last=0;async function check(){if(document.visibilityState!=="visible"||pending||controller.signal.aborted||Date.now()-last<60_000)return;last=Date.now();if(cryptoCache&&last-cryptoCache.checkedAt<60_000){setOtherCrypto(cryptoCache.rows);setNow(last);return;}pending=true;try{const res=await fetch("/api/crypto/market?view=quotes",{signal:controller.signal,cache:"no-store"});const data=await res.json();if(!controller.signal.aborted&&res.ok&&Array.isArray(data.quotes)){cryptoCache={rows:data.quotes,checkedAt:last};setOtherCrypto(data.quotes);}if(res.status===429)last=Date.now();}catch{}finally{pending=false;setNow(Date.now());}}void check();const timer=window.setInterval(check,60_000);document.addEventListener("visibilitychange",check);return()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",check);};},[ownCrypto]);
 const activeCrypto=cryptoQuotes??otherCrypto,stockData=stockQuotes?.key===key?stockQuotes.rows:{};
 return <aside className="radar-chart-side" aria-label="Chart symbol navigator">
   <div className="radar-chart-side-title"><strong>Research list</strong><button type="button" onClick={onClose} aria-label="Hide symbol navigator" title="Collapse research list">⌄</button></div>
   <ChartSymbolSearch symbol={symbol}/>
   <div className="radar-watch-columns"><span>Symbol</span><span>USD</span><span>Change</span></div>
   <div className="radar-chart-side-group"><span className="eyebrow">Stock watchlist · IEX</span>{stocks.length?stocks.map(s=><Link className="radar-chart-symbol" key={s} href={"/chart/"+encodeURIComponent(s)} prefetch={false} aria-current={s===symbol?"page":undefined}><span className="radar-watch-identity"><strong>{s}</strong><small>{chartCompanyName(s)===s?"US equity":chartCompanyName(s)}</small></span><QuoteCells row={chartStockWatchRow(stockData[s],s,new Date(now))}/></Link>):<span className="muted text-xs">No saved symbols</span>}<Link className="radar-watch-manage" href="/watchlist" prefetch={false}>Manage watchlist ↗</Link></div>
   <div className="radar-chart-side-group"><span className="eyebrow">Crypto · Alpaca US</span>{cryptoPairs.map(p=>{const q=activeCrypto.find(value=>value.symbol===p.symbol),valid=q&&Number.isFinite(q.midpoint)&&q.midpoint>0&&Number.isFinite(Date.parse(q.asOf))&&Date.parse(q.asOf)<=(quoteNow??now);const dated=!q||cryptoObservationStatus(q.asOf,quoteNow??now)!=="current";return <Link className="radar-chart-symbol" key={p.symbol} href={cryptoChartHref(p.symbol)} prefetch={false} aria-current={p.symbol===symbol?"page":undefined}><span className="radar-watch-identity"><strong>{p.symbol}</strong><small>{p.name}</small></span><QuoteCells row={valid?{price:q.midpoint,asOf:q.asOf,change:!dated&&typeof q.changePercent==="number"&&Number.isFinite(q.changePercent)?q.changePercent:null,dated}:null}/></Link>;})}</div>
   <p className="radar-watch-note">Stocks: last IEX trade, regular-session change. Crypto: quote midpoint, UTC day change. Dated observations are marked; — means unavailable. Up to 30 stock quotes per refresh.</p>
 </aside>;
}
