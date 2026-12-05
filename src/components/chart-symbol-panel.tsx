"use client";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect,useState} from "react";
import {readWatchlist} from "../lib/watchlist-storage";
import {cryptoPairs,cryptoChartHref} from "../lib/market/crypto-market";

export function ChartSymbolPanel({symbol,onClose}:{symbol:string;onClose:()=>void}){
 const router=useRouter();
 const [query,setQuery]=useState(""),[watchlist,setWatchlist]=useState<string[]>([]),[error,setError]=useState("");
 useEffect(()=>{const refresh=()=>setWatchlist(readWatchlist());const frame=requestAnimationFrame(refresh);window.addEventListener("storage",refresh);return()=>{cancelAnimationFrame(frame);window.removeEventListener("storage",refresh);};},[]);
 const submit=()=>{
  const text=query.trim().toUpperCase(),pair=cryptoPairs.find(p=>p.symbol===text||p.symbol.replace("/","-")===text);
  if(pair){router.push(cryptoChartHref(pair.symbol));return;}
  if(/^[A-Z][A-Z0-9.-]{0,14}$/.test(text)){router.push("/chart/"+encodeURIComponent(text));return;}
  setError("Enter a stock ticker or supported crypto pair.");
 };
 return <aside className="radar-chart-side" aria-label="Chart symbol navigator">
   <div className="radar-chart-side-title"><strong>Research list</strong><button type="button" onClick={onClose} aria-label="Hide symbol navigator">×</button></div>
   <form onSubmit={e=>{e.preventDefault();submit();}} className="radar-symbol-search">
     <label htmlFor="radar-chart-symbol">Open symbol</label><div><input id="radar-chart-symbol" value={query} onChange={e=>{setQuery(e.target.value);setError("");}} placeholder="NVDA or BTC/USD" maxLength={20}/><button type="submit" className="control">Go</button></div>
     {error&&<p role="status">{error}</p>}
   </form>
   <div className="radar-chart-side-group"><span className="eyebrow">Current</span><strong>{symbol}</strong><span className="muted text-xs">USD · {symbol.includes("/")?"Alpaca crypto":"Alpaca IEX"}</span></div>
   <div className="radar-chart-side-group"><span className="eyebrow">Stock watchlist</span>{watchlist.length?watchlist.map(s=><Link className="radar-chart-symbol" key={s} href={"/chart/"+encodeURIComponent(s)} prefetch={false} aria-current={s===symbol?"page":undefined}>{s}<span aria-hidden="true">↗</span></Link>):<span className="muted text-xs">No saved symbols</span>}<Link className="text-xs muted" href="/watchlist" prefetch={false}>Manage watchlist</Link></div>
   <div className="radar-chart-side-group"><span className="eyebrow">Crypto markets</span>{cryptoPairs.map(p=><Link className="radar-chart-symbol" key={p.symbol} href={cryptoChartHref(p.symbol)} prefetch={false} aria-current={p.symbol===symbol?"page":undefined}>{p.symbol}<span>{p.name}</span></Link>)}</div>
 </aside>;
}
