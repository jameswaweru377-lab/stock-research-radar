"use client";
import Link from "next/link";
import {useMemo,useSyncExternalStore} from "react";
import {portfolioStorageKey,portfolioMetrics,readPortfolio,shareValueCents,type PortfolioRead} from "../lib/paper-portfolio";
const loading=Symbol("loading"),unavailable=Symbol("unavailable");
type Snapshot=string|null|typeof loading|typeof unavailable;
type Reading=PortfolioRead|{status:"loading"};
function getSnapshot():Snapshot{try{return localStorage.getItem(portfolioStorageKey);}catch{return unavailable;}}
function subscribe(listener:()=>void){
 const storage=(event:StorageEvent)=>{if(event.key===portfolioStorageKey||event.key===null)listener();};
 window.addEventListener("storage",storage);window.addEventListener("radar:paper-portfolio",listener);window.addEventListener("focus",listener);
 return()=>{window.removeEventListener("storage",storage);window.removeEventListener("radar:paper-portfolio",listener);window.removeEventListener("focus",listener);};
}
const amount=(cents:number)=>(cents/100).toLocaleString("en-US",{style:"currency",currency:"USD"});
const time=(at:string)=>new Intl.DateTimeFormat("en-GB",{dateStyle:"short",timeStyle:"short",timeZone:"Africa/Nairobi"}).format(new Date(at))+" EAT";
export function ChartPaperLedgerContent({reading}:{reading:Reading}){
 const portfolio=reading.status==="ready"?reading.portfolio:null,metrics=portfolio?portfolioMetrics(portfolio):null;
 return <div className="radar-chart-paper-ledger" aria-label="Paper trading ledger">
  <header><strong>Paper portfolio</strong><span className="muted">Local simulation · recorded ledger marks, not live quotes</span><Link href="/portfolio">Open paper portfolio ↗</Link></header>
  {!portfolio||!metrics?<p role="status" className="muted">{reading.status==="loading"?"Loading local ledger…":reading.status==="empty"?"No paper portfolio yet. Initialize a simulation in the paper portfolio.":reading.status==="invalid"?"Stored ledger failed validation. No data was changed.":"Browser storage unavailable."}</p>:<>
   <div className="radar-paper-metrics"><div><span>Virtual cash</span><strong>{amount(portfolio.cashCents)}</strong></div><div><span>Recorded equity</span><strong>{amount(metrics.equityCents)}</strong></div><div><span>Holdings</span><strong>{amount(metrics.marketValueCents)}</strong></div><div><span>Open positions</span><strong>{portfolio.positions.length}</strong></div></div>
   {(portfolio.killSwitch||portfolio.drawdownLatched)&&<p role="status" className="muted">Simulation risk controls active.</p>}
   <div className="radar-paper-tables"><section><h3>Positions</h3>{portfolio.positions.length?<table><thead><tr><th>Symbol</th><th>Shares</th><th>Ledger mark</th><th>Value</th></tr></thead><tbody>{portfolio.positions.map(position=><tr key={position.symbol}><td><Link href={"/stocks/"+encodeURIComponent(position.symbol)}>{position.symbol}</Link></td><td>{position.quantity.toLocaleString("en-US")}</td><td title={time(position.markedAt)}>{amount(position.markCents)}</td><td>{amount(shareValueCents(position.quantity,position.markCents))}</td></tr>)}</tbody></table>:<p className="muted">No open positions.</p>}</section>
    <section><h3>Recent ledger activity</h3><ul>{portfolio.events.slice(-8).reverse().map((event,index)=><li key={event.at+":"+index}><span>{event.kind==="start"?"Ledger initialized":event.kind==="fill"?"Simulated fill · "+event.order.symbol:event.kind==="mark"?"Recorded mark · "+event.symbol:event.enabled?"Risk switch activated":"Risk switch released"}</span><span className="muted">{time(event.at)}</span></li>)}</ul></section></div>
  </>}
 </div>;
}
export function ChartPaperLedger(){
 const raw=useSyncExternalStore<Snapshot>(subscribe,getSnapshot,()=>loading);
 const reading=useMemo<Reading>(()=>raw===loading?{status:"loading"}:raw===unavailable?{status:"unavailable"}:readPortfolio({getItem:()=>raw,setItem:()=>{}}),[raw]);
 return <ChartPaperLedgerContent reading={reading}/>;
}
