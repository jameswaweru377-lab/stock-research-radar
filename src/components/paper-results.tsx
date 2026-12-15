"use client";
import {useEffect,useMemo} from "react";
import Link from "next/link";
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
 return <div className="radar-redesign-page space-y-3">
  <header><h1>My practice results</h1>
   <p className="muted">Pretend buys you made on stock pages. Paper money only, saved in this browser. These are facts about what already happened, not predictions.</p></header>
  {sum.closed>0&&<p><strong>{sum.closed} finished</strong> · {sum.wins} ended in profit · average {sum.avgPct===null?"—":pct(sum.avgPct)} per pick. A handful of picks says very little, so judge it over many.</p>}
  {picks.length===0?<p className="muted">Nothing here yet. Open any stock and use “Paper buy”. <Link href="/ranked" prefetch={false}>Browse Ranked</Link></p>:
  <div className="overflow-x-auto"><table className="radar-table"><thead><tr><th>Stock</th><th>Type</th><th>Bought</th><th>Price in</th><th>Now / out</th><th>Result</th><th>Biggest drop</th><th></th></tr></thead><tbody>
   {picks.map(p=>{const r=pickResultPct(p),w=pickWorstDropPct(p);return <tr key={p.id}>
    <th scope="row"><Link href={"/stocks/"+encodeURIComponent(p.symbol)} prefetch={false}>{p.symbol}</Link></th>
    <td>{p.mode==="long"?"Long term":"Today only"}</td><td>{when(p.entryAt)}</td><td>{money(p.entryPrice)}</td>
    <td>{money(p.status==="closed"?p.exitPrice??p.lastPrice:p.lastPrice)}{p.status==="closed"&&p.closeReason==="day-end"?" (day end)":""}</td>
    <td style={{color:r>0?"var(--green)":r<0?"var(--red)":undefined}}>{pct(r)}</td><td>{w===0?"none":pct(w)}{p.alerted?" ⚠":""}</td>
    <td>{p.status==="open"?<button className="control" onClick={()=>update(c=>closePick(c,p.id,p.lastPrice,new Date()))}>Paper sell</button>:"Closed"}</td></tr>;})}
  </tbody></table></div>}
  {picks.some(p=>p.status==="closed")&&<button className="control" onClick={()=>update(c=>c.filter(p=>p.status==="open"))}>Clear finished picks</button>}
 </div>;
}
