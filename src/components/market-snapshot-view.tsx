"use client";
import {useState} from "react";
import type {AlpacaMarketEvidence,AlpacaSnapshotBar} from "../lib/market/alpaca";
import {marketSnapshotEvidence} from "../lib/market/snapshot-display";
import {CurrencyAmount} from "./currency";
const count=(v:number|null)=>v===null?"Unavailable":new Intl.NumberFormat("en-US",{maximumFractionDigits:0}).format(v);
const money=(v:number|null)=>v===null?"Unavailable":<CurrencyAmount value={v}/>;
const at=(value:string)=>value.replace("T"," ").replace(/\.\d+Z$/,"Z").replace(/Z$/," UTC");
function BarDetails({title,bar}:{title:string;bar:AlpacaSnapshotBar|null}){
  return <div className="border border-[var(--line)] rounded-xl p-3 space-y-2">
    <h3 className="font-semibold">{title}</h3>{bar?<><p className="muted text-xs">Interval begins {at(bar.asOf)} · {bar.session} · {bar.status} at retrieval</p>
    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
      {([["Open",bar.open],["High",bar.high],["Low",bar.low],["Close",bar.close],["VWAP",bar.vwap]] as const).map(([label,value])=><div key={label}><dt className="muted">{label}</dt><dd className="font-semibold">{money(value)}</dd></div>)}
      <div><dt className="muted">Volume</dt><dd className="font-semibold">{count(bar.volume)}</dd></div><div><dt className="muted">Trades</dt><dd className="font-semibold">{count(bar.tradeCount)}</dd></div>
    </dl></>:<p className="muted text-sm">No validated bar available.</p>}
  </div>;
}
export function MarketSnapshotView({symbol,automatic}:{symbol:string;automatic:AlpacaMarketEvidence|null}){
  const [manual,setManual]=useState<{symbol:string;loading:boolean;evidence:AlpacaMarketEvidence|null;failed?:boolean}|null>(null);
  const active=manual?.symbol===symbol?manual:null;
  const selected=active?.evidence&&(!automatic||Date.parse(active.evidence.retrievedAt)>=Date.parse(automatic.retrievedAt))?active.evidence:automatic;
  async function refresh(){
    if(active?.loading)return;
    setManual({symbol,loading:true,evidence:active?.evidence??null});
    try{
      const response=await fetch("/api/market/quotes?symbols="+encodeURIComponent(symbol),{cache:"no-store",signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error();
      const payload=await response.json();
      const evidence=payload.status==="ok"?marketSnapshotEvidence(payload.quotes?.[symbol],symbol):null;
      if(!evidence)throw Error();
      setManual({symbol,loading:false,evidence});
    }catch{setManual({symbol,loading:false,evidence:null,failed:true});}
  }
  return <section className="panel p-5 space-y-3" aria-label="Market snapshot evidence">
    <div className="flex flex-wrap gap-2 justify-between items-center"><h2 className="font-semibold text-xl">Market snapshot &amp; liquidity</h2><button className="control" type="button" disabled={active?.loading} onClick={()=>void refresh()}>{active?.loading?"Checking…":"Check latest snapshot"}</button></div>
    <p className="muted text-sm">Private owner research · raw USD observations. Each snapshot identifies its provider feed and timestamp. Delayed SIP is consolidated but delayed, IEX is single-venue, and overnight midpoints are indicative rather than executed trades.</p>
    {active?.failed&&<p role="status" className="muted">Latest snapshot request unavailable. Existing observations, if any, remain labelled with their original retrieval date.</p>}
    {!selected?<p className="muted">No market snapshot available. Use the button to check outside regular market hours.</p>:<>
      <p className="studio-meta">Retrieved {at(selected.retrievedAt)} · {selected.source}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="border border-[var(--line)] rounded-xl p-3 space-y-2"><h3 className="font-semibold">Latest trade</h3>{selected.latestTrade?<><p className="muted text-xs">{at(selected.latestTrade.asOf)} · {selected.latestTrade.session} · {selected.latestTrade.status} at retrieval</p><dl className="grid grid-cols-2 gap-2"><div><dt className="muted text-xs">Price</dt><dd className="font-semibold">{money(selected.latestTrade.price)}</dd></div><div><dt className="muted text-xs">Shares traded</dt><dd className="font-semibold">{count(selected.latestTrade.size)}</dd></div></dl></>:<p className="muted text-sm">No overnight trade print is available. The headline price uses the indicative bid/ask midpoint.</p>}</div>
        <div className="border border-[var(--line)] rounded-xl p-3 space-y-2"><h3 className="font-semibold">Bid / ask</h3>{selected.latestQuote?<><p className="muted text-xs">{at(selected.latestQuote.asOf)} · {selected.latestQuote.session} · {selected.latestQuote.status} at retrieval</p>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div><dt className="muted">Bid</dt><dd>{money(selected.latestQuote.bid)}</dd></div><div><dt className="muted">Ask</dt><dd>{money(selected.latestQuote.ask)}</dd></div>
            <div><dt className="muted">Bid size ({selected.latestQuote.sizeUnit})</dt><dd>{count(selected.latestQuote.bidSize)}</dd></div><div><dt className="muted">Ask size ({selected.latestQuote.sizeUnit})</dt><dd>{count(selected.latestQuote.askSize)}</dd></div>
            <div><dt className="muted">Bid/ask spread</dt><dd>{money(selected.latestQuote.spread)}</dd></div><div><dt className="muted">Spread / midpoint</dt><dd>{selected.latestQuote.spreadPercent===null?"Unavailable":selected.latestQuote.spreadPercent.toFixed(2)+"%"}</dd></div>
          </dl></>:<p className="muted text-sm">Validated bid / ask unavailable.</p>}</div>
      </div>
      <details open><summary className="font-semibold">Snapshot price and trading activity</summary><div className="grid gap-3 pt-3 lg:grid-cols-3"><BarDetails title="Latest minute bar" bar={selected.minuteBar}/><BarDetails title="Current daily aggregate (may be incomplete)" bar={selected.dailyBar}/><BarDetails title="Prior daily aggregate" bar={selected.previousDailyBar}/></div></details>
      <p className="muted text-xs">VWAP is volume-weighted average price. Spread and trade timestamps refer to the selected provider feed. Overnight and delayed quote midpoints are not executed trade prices. No snapshot number is used as a historical split-adjusted return.</p>
    </>}
  </section>;
}
