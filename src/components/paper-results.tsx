"use client";
import {useEffect,useMemo} from "react";
import Link from "next/link";
import {PageCover} from "./page-cover";
import {CompanyLogo} from "./company-logo";
import {closeEndedDayPicks,closePick,markPicks,pickResultPct,pickWorstDropPct,summarize} from "../lib/paper-picks";
import {useSessionQuotes} from "./use-session-quotes";
import {usePaperPicks} from "./use-paper-picks";
const money=(n:number)=>n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const pct=(n:number)=>(n>0?"+":"")+n.toFixed(2)+"%";
const when=(iso:string)=>new Date(iso).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});

export function PaperResults(){
 const {picks,update}=usePaperPicks();
 const openSymbols=useMemo(()=>[...new Set(picks.filter(p=>p.status==="open").map(p=>p.symbol))],[picks]);
 const quotes=useSessionQuotes(openSymbols,60_000);
 useEffect(()=>{
  update(current=>{
   let next=current;
   for(const [symbol,q] of Object.entries(quotes))if(q.status!=="stale")next=markPicks(next,symbol,q.price,new Date());
   return closeEndedDayPicks(next,new Date());
  });
 },[quotes,update]);
 const sum=summarize(picks);
 return <div className="d-stack d-tight">
  <PageCover kind="media" shape="wave" title="Your practice picks" lede="Pretend buys you made on stock pages, and what happened next. Paper money only, saved in this browser."><Link className="d-btn" href="/portfolio" prefetch={false}>Practice portfolio</Link></PageCover>
  {sum.closed>0&&<div className="d-row pick-facts"><div className="d-block" data-kind="good" data-soft><b>{sum.wins} of {sum.closed}</b><span>finished picks ended in profit</span></div><div className="d-block" data-kind="shop" data-soft><b>{sum.avgPct===null?"—":pct(sum.avgPct)}</b><span>average result per pick</span></div><p className="d-note">A handful of picks says very little, so judge it over many.</p></div>}
  {picks.length===0?<div className="d-block"><p className="watch-empty">Nothing here yet. Open any stock and make a practice buy.</p><Link className="d-btn" href="/ranked?view=companies" prefetch={false}>See the ranked companies</Link></div>:
  <div className="d-scroll" tabIndex={0} role="region" aria-label="Practice picks"><table className="d-table"><thead><tr><th>Stock</th><th>Type</th><th>Bought</th><th>Price in</th><th>Now / out</th><th>Result</th><th>Biggest drop</th><th><span className="sr-only">Sell</span></th></tr></thead><tbody>
   {picks.map(p=>{const r=pickResultPct(p),w=pickWorstDropPct(p);return <tr key={p.id}>
    <th scope="row"><Link className="d-name" href={"/stocks/"+encodeURIComponent(p.symbol)} prefetch={false}><CompanyLogo symbol={p.symbol} size={40}/><b>{p.symbol}</b></Link></th>
    <td>{p.mode==="long"?"Long term":"Today only"}</td><td>{when(p.entryAt)}</td><td>{money(p.entryPrice)}</td>
    <td>{money(p.status==="closed"?p.exitPrice??p.lastPrice:p.lastPrice)}{p.status==="closed"&&p.closeReason==="day-end"?" (day end)":""}</td>
    <td className={r>0?"d-up":r<0?"d-down":undefined}>{pct(r)}</td><td>{w===0?"none":pct(w)}{p.alerted?" ⚠":""}</td>
    <td>{p.status==="open"?<button className="control" onClick={()=>update(c=>closePick(c,p.id,p.lastPrice,new Date()))}>Paper sell</button>:"Closed"}</td></tr>;})}
  </tbody></table></div>}
  {picks.some(p=>p.status==="closed")&&<button className="control" style={{alignSelf:"flex-start"}} onClick={()=>update(c=>c.filter(p=>p.status==="open"))}>Clear finished picks</button>}
 </div>;
}
