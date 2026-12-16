"use client";
import { useState } from "react";
import Link from "next/link";
import { OverviewAreaChart } from "./overview-area-chart";
import { signedValue,displayPrice,SymbolFacts,compactNumber } from "./symbol-research";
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
 return <article className="radar-symbol-overview" id="overview" data-crypto>
 <div className="stock-top"><section className="d-hero stock-hero" data-kind="coin" aria-label={name+" price"}><div className="stock-hero-top"><div className="stock-hero-name"><p>{symbol}, trades day and night</p><h1>{name}</h1><strong className="d-big">{quote?"$"+displayPrice(quote.midpoint):"Unavailable"}</strong>{change!=null&&<p className="stock-hero-move">{change>0?"Up ":change<0?"Down ":"No change, "}{Math.abs(change).toFixed(2)}% since midnight UTC</p>}<small>{quote?(fresh?"":"Old price, ")+dateTime(quote.asOf)+". Middle of buy and sell price, Alpaca US crypto":"No current quote"}</small></div>
 <div className="stock-hero-actions"><Link className="d-btn" href={cryptoChartHref(symbol)} prefetch={false}>Full chart</Link><Link className="d-btn" data-second href="/crypto-markets">All coins</Link></div></div>
 <section className="radar-overview-price-card"><OverviewAreaChart symbol={symbol} bars={filtered} source="Alpaca US crypto, hourly" previousClose={range==="1D"?quote?.previousClose:null} change={perf} fullHref={cryptoChartHref(symbol)} loading={loading}/><div className="radar-overview-ranges">{(["1D","5D","All"] as const).map(r=><button key={r} aria-pressed={r===range} onClick={()=>setRange(r)}>{r==="All"?"All we have":r==="1D"?"1 day":"5 days"}</button>)}</div></section></section></div>
 <div className="stock-lower"><div><section id="key-stats" className="radar-overview-section"><h2>Key numbers</h2><SymbolFacts facts={[...cryptoQuoteFacts(quote),...(stats?[{label:"Last 24 hours",value:signedValue(stats.change,"%")},{label:"24h closed-bar volume",value:compactNumber(stats.volume)+" "+symbol.split("/")[0]},{label:"24h range",value:displayPrice(stats.low)+" – "+displayPrice(stats.high)+" USD"}]:[]),{label:"Coverage",value:"Alpaca US crypto"}]}/>{stats&&<p className="muted">24 hours of closed hourly bars through {dateTime(stats.end)}. Not global exchange volume.</p>}</section></div>
 <div className="stock-lower-side"><section className="radar-overview-section"><h2>Risk checks</h2><p>{cryptoRiskText}</p></section></div></div></article>;
}
