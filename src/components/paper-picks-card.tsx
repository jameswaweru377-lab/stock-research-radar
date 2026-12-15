"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {closeEndedDayPicks,closePick,markPicks,openPick,pickResultPct,pickWorstDropPct,type PickMode} from "../lib/paper-picks";
import {usePaperPicks} from "./use-paper-picks";
const money=(n:number)=>n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const pct=(n:number)=>(n>0?"+":"")+n.toFixed(2)+"%";
const tone=(n:number)=>n>0?"var(--green)":n<0?"var(--red)":undefined;

/** Pretend buy and sell for one stock. Facts only: no prediction, no real order. */
export function PaperPicksCard({symbol,price,live}:{symbol:string;price:number|null;live:boolean}){
 const {picks,update}=usePaperPicks();
 const [alert,setAlert]=useState("10");
 const mine=picks.filter(p=>p.symbol===symbol&&p.status==="open");
 useEffect(()=>{
  if(price===null||!live)return;
  update(current=>closeEndedDayPicks(markPicks(current,symbol,price,new Date()),new Date()));
 },[price,live,symbol,update]);
 const buy=(mode:PickMode)=>{if(price!==null)update(current=>openPick(current,{symbol,mode,price,now:new Date(),alertPct:alert==="none"?null:Number(alert)}));};
 return <section className="radar-overview-section" id="paper-picks" aria-label="Paper buy and sell">
  <h2>Practice buy (paper money)</h2>
  <p className="muted">Pretend you bought {symbol} now and watch what happens. No real money, nothing is ordered, and this is not a prediction.</p>
  <div style={{display:"flex",flexWrap:"wrap",gap:8,alignItems:"center",margin:"8px 0"}}>
   <button className="control" disabled={price===null} onClick={()=>buy("long")}>Paper buy · long term</button>
   <button className="control" disabled={price===null} onClick={()=>buy("day")}>Paper buy · today only</button>
   <label className="muted" style={{display:"inline-flex",gap:6,alignItems:"center"}}>Warn me if it falls
    <select value={alert} onChange={e=>setAlert(e.target.value)} aria-label="Warn me if it falls by">
     <option value="5">5%</option><option value="10">10%</option><option value="20">20%</option><option value="none">never</option>
    </select></label>
  </div>
  <p className="muted">{price===null?"No price available yet.":"Entry price: "+money(price)+" USD"+(live?" (live, IEX one exchange)":" (last close, the market is not live)")+". Today-only picks close by themselves at the end of the US trading day, at the last price we saw."}</p>
  {mine.map(p=>{const r=pickResultPct(p),w=pickWorstDropPct(p);return <div key={p.id} className="radar-pick-row" style={{display:"grid",gap:2,padding:"8px 0",borderTop:"1px solid var(--line)"}}>
   <strong>{p.mode==="long"?"Long term":"Today only"} · bought at {money(p.entryPrice)}</strong>
   <span>Now {money(p.lastPrice)} · <b style={{color:tone(r)}}>{pct(r)}</b> · biggest drop since entry {w===0?"none yet":pct(w)}</span>
   {p.alerted&&<span role="status" style={{color:"var(--red)"}}>Fell {p.alertPct}% or more from your entry at some point.</span>}
   <span><button className="control" onClick={()=>update(current=>closePick(current,p.id,p.lastPrice,new Date()))}>Paper sell at {money(p.lastPrice)}</button></span>
  </div>;})}
  <p className="muted">{mine.length?"":"No open practice buys for "+symbol+". "}<Link href="/paper-results" prefetch={false}>See all my practice results</Link></p>
  <p className="muted">Our own test: small stocks that jumped 20%+ in a day fell back afterward on average. Today-only buys on those are risky even with paper money.</p>
 </section>;
}
