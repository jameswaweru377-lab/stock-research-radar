"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {closeEndedDayPicks,closePick,markPicks,openPick,pickResultPct,pickWorstDropPct,type PickMode} from "../lib/paper-picks";
import {usePaperPicks} from "./use-paper-picks";
const money=(n:number)=>n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const pct=(n:number)=>(n>0?"+":"")+n.toFixed(2)+"%";
const tone=(n:number)=>n>0?"up":n<0?"down":"flat";

/** Pretend buy and sell for one stock. Facts only: no prediction, no real order. */
/** Name the feed behind a live practice price; outside the regular session it is not IEX. */
export function livePriceLabel(feed:string|null|undefined){
 const f=(feed??"").toLowerCase();
 return f.includes("boats")||f==="overnight"?"Overnight · 15 min behind":f==="sip"||f==="delayed_sip"?"All exchanges · 15 min behind":"Live · IEX, one exchange";
}
export function PaperPicksCard({symbol,price,live,feed}:{symbol:string;price:number|null;live:boolean;feed?:string|null}){
 const {picks,update}=usePaperPicks();
 const [alert,setAlert]=useState("10"),[tab,setTab]=useState<"buy"|"sell">("buy"),[mode,setMode]=useState<PickMode>("long");
 const mine=picks.filter(p=>p.symbol===symbol&&p.status==="open");
 useEffect(()=>{
  if(price===null||!live)return;
  update(current=>closeEndedDayPicks(markPicks(current,symbol,price,new Date()),new Date()));
 },[price,live,symbol,update]);
 const buy=()=>{if(price===null)return;update(current=>openPick(current,{symbol,mode,price,now:new Date(),alertPct:alert==="none"?null:Number(alert)}));setTab("sell");};
 return <section className="d-block paper-ticket" data-kind="shop" id="paper-picks" aria-label="Paper buy and sell">
  <header className="paper-ticket-head"><h2>Try it with practice money</h2></header>
  <div className="paper-tabs" role="tablist" aria-label="Buy or sell">
   <button type="button" role="tab" aria-selected={tab==="buy"} data-side="buy" onClick={()=>setTab("buy")}>Buy</button>
   <button type="button" role="tab" aria-selected={tab==="sell"} data-side="sell" onClick={()=>setTab("sell")}>Sell{mine.length?" · "+mine.length:""}</button>
  </div>
  {tab==="buy"?<div className="paper-body">
   <div className="paper-price"><span>{symbol} price</span><strong>{price===null?"—":"$"+money(price)}</strong><small>{price===null?"No price available yet":live?livePriceLabel(feed):"Last close · market not live"}</small></div>
   <div className="paper-field"><span>Hold it</span>
    <div className="paper-seg" role="group" aria-label="How long to hold">
     <button type="button" aria-pressed={mode==="long"} onClick={()=>setMode("long")}>Long term</button>
     <button type="button" aria-pressed={mode==="day"} onClick={()=>setMode("day")}>Today only</button>
    </div></div>
   <label className="paper-field"><span>Warn me if it falls</span>
    <select value={alert} onChange={e=>setAlert(e.target.value)} aria-label="Warn me if it falls by">
     <option value="5">5%</option><option value="10">10%</option><option value="20">20%</option><option value="none">Never</option>
    </select></label>
   <button type="button" className="paper-go" data-side="buy" disabled={price===null} onClick={buy}>Practice buy {price===null?"":"at $"+money(price)}</button>
   <p className="paper-note">{mode==="day"?"Today-only picks close by themselves at the end of the US trading day, at the last price we saw.":"Stays open until you sell it."} No real money and nothing is ordered.</p>
  </div>:<div className="paper-body">
   {mine.length?mine.map(p=>{const r=pickResultPct(p),w=pickWorstDropPct(p);return <article key={p.id} className="paper-position">
    <div className="paper-position-top"><span className="paper-chip">{p.mode==="long"?"Long term":"Today only"}</span><b data-tone={tone(r)}>{pct(r)}</b></div>
    <dl><div><dt>Bought at</dt><dd>${money(p.entryPrice)}</dd></div><div><dt>Now</dt><dd>${money(p.lastPrice)}</dd></div><div><dt>Biggest drop</dt><dd>{w===0?"None yet":pct(w)}</dd></div></dl>
    {p.alerted&&<p role="status" className="paper-alert">Fell {p.alertPct}% or more from your entry at some point.</p>}
    <button type="button" className="paper-go" data-side="sell" onClick={()=>update(current=>closePick(current,p.id,p.lastPrice,new Date()))}>Practice sell at ${money(p.lastPrice)}</button>
   </article>;}):<p className="paper-empty">No open practice buys for {symbol}.<br/><button type="button" className="paper-link" onClick={()=>setTab("buy")}>Make one →</button></p>}
  </div>}
  <footer className="paper-foot"><Link href="/paper-results" prefetch={false}>See all my practice results</Link><p>Our own test: small stocks that jumped 20%+ in a day fell back afterward on average. Today-only buys on those are risky even with paper money.</p></footer>
 </section>;
}
