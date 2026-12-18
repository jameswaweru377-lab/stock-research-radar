"use client";
import {useEffect,useState} from "react";
import {ipoItems,type IpoItem} from "../lib/market/ipo-list";
import type {FinnhubEvidence} from "../lib/studio/finnhub-evidence";

const day=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"});
const money=(n:number|null)=>n==null?"—":n>=1e9?"$"+(n/1e9).toFixed(1)+"B":"$"+(n/1e6).toFixed(0)+"M";
/** New US listings from the Finnhub IPO calendar. Information only, not a recommendation. */
export function UpcomingIpos(){
 const [items,setItems]=useState<IpoItem[]|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  // AAPL is only a placeholder: the IPO calendar is market-wide and the route needs a symbol.
  fetch("/api/account/research/finnhub-evidence?symbol=AAPL&group=ipos",{credentials:"same-origin"}).then(r=>r.ok?r.json():Promise.reject()).then(j=>{
   const ev=(j.evidence as FinnhubEvidence[]|undefined)?.[0];
   if(!ev||!["ok","partial"].includes(ev.status))return setFailed(true);
   setItems(ipoItems(ev.rows,new Date().toISOString().slice(0,10)));
  }).catch(()=>setFailed(true));
 },[]);
 return <section className="d-block" aria-label="Upcoming IPOs">
  <h2 className="d-h2">Upcoming IPOs</h2>
  <p className="d-note">New US listings from the next 2 weeks, plus the last 2 weeks. Dates can move or be cancelled. Something to research, not a signal to buy.</p>
  {failed?<p className="watch-empty">The IPO list is not available right now. It shows when you are signed in as the owner.</p>
  :!items?<p className="watch-empty">Loading…</p>
  :!items.length?<p className="watch-empty">No IPOs in this window.</p>
  :<div className="d-scroll" tabIndex={0} role="region" aria-label="Upcoming IPOs table"><table className="d-table">
   <thead><tr><th scope="col">Company</th><th scope="col">Date</th><th scope="col">Exchange</th><th scope="col">Status</th><th scope="col" data-align="right">Price range</th><th scope="col" data-align="right" title="Shares × top of the price range">Size</th></tr></thead>
   <tbody>{items.map(i=><tr key={i.id}>
    <th scope="row"><b>{i.symbol}</b> <span className="d-note">{i.name}</span>{i.spac&&<div className="d-note">Blank-check company (SPAC)</div>}</th>
    <td>{day(i.date)}{i.upcoming?"":" (past)"}</td><td>{i.exchange}</td><td>{i.status}</td>
    <td data-align="right">{i.price?"$"+i.price:"—"}</td><td data-align="right">{money(i.raise)}</td>
   </tr>)}</tbody></table></div>}
 </section>;
}
