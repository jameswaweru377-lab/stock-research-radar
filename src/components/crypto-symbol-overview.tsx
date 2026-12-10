"use client";
import { useState } from "react";
import Link from "next/link";
import { CompanyLogo } from "./company-logo";
import { OverviewAreaChart } from "./overview-area-chart";
import { signedValue,displayPrice,movement,SymbolFacts,compactNumber } from "./symbol-research";
import { cryptoPairs,cryptoChartHref,cryptoObservationStatus,type CryptoPair,type CryptoQuote } from "../lib/market/crypto-market";
import type { ChartBar } from "../lib/market/chart-intervals";

export const cryptoRiskText="Risk observations are validated for US stocks only; not shown for crypto.";
export function completed24h(bars:ChartBar[],now:number,interval:string){
 const step=interval==="1h"?3600000:interval==="15m"?900000:interval==="5m"?300000:interval==="1m"?60000:0;
 if(!step)return null;
 const count=86400000/step,end=Math.floor(now/step)*step;
 const series=bars.filter(b=>Date.parse(b.timestamp)>=end-86400000&&Date.parse(b.timestamp)<end).sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
 if(series.length!==count||series.some((b,i)=>Date.parse(b.timestamp)!==end-86400000+i*step||!Number.isFinite(b.volume)||b.volume<0))return null;
 const first=series[0],last=series.at(-1)!;
 return {volume:series.reduce((s,b)=>s+b.volume,0),high:Math.max(...series.map(b=>b.high)),low:Math.min(...series.map(b=>b.low)),change:first.open>0?(last.close/first.open-1)*100:null,end:new Date(end).toISOString()};
}
export function cryptoQuoteFacts(quote:CryptoQuote|undefined){
 if(!quote)return [];
 const spread=quote.ask-quote.bid;
 return [{label:"Bid",value:displayPrice(quote.bid)+" USD"},{label:"Ask",value:displayPrice(quote.ask)+" USD"},{label:"Spread",value:displayPrice(spread)+" USD"},...(quote.utcDay?[{label:"UTC day volume",value:compactNumber(quote.utcDay.volume)+" "+quote.symbol.split("/")[0]},{label:"UTC day range",value:displayPrice(quote.utcDay.low)+" – "+displayPrice(quote.utcDay.high)+" USD"}]:[])];
}
const dateTime=(t:string)=>new Intl.DateTimeFormat("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"}).format(new Date(t))+" EAT";
export function CryptoOverview({symbol,quote,bars,now,loading}:{symbol:CryptoPair;quote:CryptoQuote|undefined;bars:ChartBar[];now:number;loading:boolean}){
 const [range,setRange]=useState<"1D"|"5D"|"All">("1D"),name=cryptoPairs.find(p=>p.symbol===symbol)?.name??symbol;
 const fresh=quote&&cryptoObservationStatus(quote.asOf,now)==="current",change=fresh?quote.changePercent:null,stats=completed24h(bars,now,"1h");
 const latest=bars.at(-1),filtered=range==="All"||!latest?bars:bars.filter(b=>Date.parse(b.timestamp)>=Date.parse(latest.timestamp)-(range==="1D"?86400000:5*86400000));
 const perf=range==="1D"?stats?.change??null:filtered.length>1&&filtered[0].close>0?(filtered.at(-1)!.close/filtered[0].close-1)*100:null;
 return <article className="radar-symbol-overview" id="overview" data-crypto><nav className="radar-overview-breadcrumb" aria-label="Breadcrumb"><Link href="/market-analysis">Markets</Link> › <Link href="/crypto-markets">Cryptocurrencies</Link> › <strong>{symbol}</strong></nav>
 <header className="radar-overview-identity"><CompanyLogo symbol={symbol} size={150}/><div><h1>{name}</h1><div className="radar-overview-status"><strong>{symbol}</strong><span className="radar-status-chip">24/7</span><span className="radar-status-chip">Alpaca US crypto midpoint</span></div><div className="radar-overview-price"><strong>{quote?displayPrice(quote.midpoint):"Unavailable"}</strong><span>USD</span>{change!=null&&<span data-move={movement(change)}>{signedValue(change,"%")} UTC day</span>}</div><p className="muted">{quote?(fresh?"Snapshot · ":"Stale snapshot · ")+dateTime(quote.asOf):"No current quote"}</p></div></header>
 <nav className="radar-overview-tabs" aria-label="Crypto overview sections"><a href="#overview">Overview</a><a href="#key-stats">Key stats</a></nav>
 <section className="radar-overview-price-card"><OverviewAreaChart symbol={symbol} bars={filtered} source="Alpaca US crypto · hourly provider bars" previousClose={range==="1D"?quote?.previousClose:null} change={perf} fullHref={cryptoChartHref(symbol)} loading={loading}/><div className="radar-overview-ranges">{(["1D","5D","All"] as const).map(r=><button key={r} aria-pressed={r===range} onClick={()=>setRange(r)}>{r==="All"?"All covered":r==="1D"?"1 day":"5 days"}</button>)}</div></section>
 <section id="key-stats" className="radar-overview-section"><h2>Key stats</h2><SymbolFacts facts={[...cryptoQuoteFacts(quote),...(stats?[{label:"24h closed-bar volume",value:compactNumber(stats.volume)+" "+symbol.split("/")[0]},{label:"24h range",value:displayPrice(stats.low)+" – "+displayPrice(stats.high)+" USD"}]:[]),{label:"Coverage",value:"Alpaca US crypto"}]}/>{stats&&<p className="muted">24h closed hourly bars through {dateTime(stats.end)}. Not global exchange volume.</p>}</section>
 {stats?.change!=null&&<section className="radar-overview-section"><h2>Performance</h2><div className="radar-performance-chips"><div><span>24h completed bars</span><strong data-move={movement(stats.change)}>{signedValue(stats.change,"%")}</strong></div>{change!=null&&<div><span>UTC day</span><strong data-move={movement(change)}>{signedValue(change,"%")}</strong></div>}</div></section>}
 <section className="radar-overview-section"><h2>Risk observations</h2><p>{cryptoRiskText}</p></section></article>;
}
