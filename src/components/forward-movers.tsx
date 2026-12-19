"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {CompanyLogo} from "./company-logo";
import {SignalText,day} from "./forward-test";
import type {MoverRow,MoversReport} from "../lib/market/forward-movers";
import type {Side} from "../lib/market/forward-test";
import {SIGNAL_STRATEGIES} from "../lib/market/forward-signals";
type Live={asOf:string;date:string|null;delayMinutes:number;error:string|null};
type State={kind:"loading"}|{kind:"hidden"}|{kind:"error";message:string}|{kind:"ok";report:MoversReport;live:Live};
const usd=(n:number)=>"$"+n.toLocaleString("en-US",{maximumFractionDigits:0});
async function fetchMovers():Promise<State>{
 try{
  const response=await fetch("/api/market/forward-movers",{credentials:"same-origin"}),data=await response.json();
  if(response.status===401)return {kind:"hidden"};
  return data.status==="ok"?{kind:"ok",report:data.report,live:data.live}:{kind:"error",message:data.reason??"The movers test could not be loaded."};
 }catch{return {kind:"error",message:"The movers test could not be loaded."};}
}
function Money({side,capital,orders,rule}:{side:Side|null;capital:number;orders:MoverRow["orders"];rule:"grok"|"gemini"}){
 const o=orders.find(x=>x.rule===rule);
 const next=o?"Next open: "+(o.side==="buy"?"buy":"sell")+(rule==="grok"?" "+o.slices+" of 3 parts":""):null;
 if(!side)return <>{next?<span>{next}</span>:<span>—</span>}</>;
 const change=(side.value/capital-1)*100;
 return <>
  <b className={change>=0?"d-up":"d-down"}>{usd(side.value)} ({change>=0?"+":"−"}{Math.abs(change).toFixed(1)}%)</b>
  <div className="d-note">{side.trades} trades, {Math.round(side.invested*100)}% invested</div>
  {next&&<div className="d-note">{next}</div>}
 </>;
}
/** The day's two biggest movers, $1,000 per strategy, each trade closed by its own rule rather than at the end of the day. */
export function MoversCard({report,live}:{report:MoversReport;live?:Live}){
 const cols=["Grok","Gemini",...SIGNAL_STRATEGIES];
 return <div className="d-block" data-kind="energy" data-soft>
  <div className="d-row" style={{justifyContent:"space-between",alignItems:"baseline",flexWrap:"wrap"}}>
   <h2 className="d-h2">Today&apos;s two most volatile stocks</h2>
   {live&&<span className="d-note">{live.error?"Live prices unavailable ("+live.error+").":"Prices are "+live.delayMinutes+" minutes behind, refreshed every minute."}</span>}
  </div>
  <p className="d-note">Each day the two biggest movers (up or down) are picked near the close and get {usd(report.capital)} per strategy, kept apart from the big companies above. They start trading at the first open after the day they were picked, and each trade closes when its own rule says so, so a trade can run for days. Small stocks swing wildly and the free price feed sees only part of their trading, so read these results with care. The saved prices here have no trading volume, so any volume check in a rule is switched off. Paper only, no real orders.</p>
  {report.rows.length===0?<p className="watch-empty">No stocks picked yet. The first pair is picked near the close of the next trading day.</p>:
   <div className="d-scroll" tabIndex={0} role="region" aria-label="Volatile stocks"><table className="d-table"><thead><tr><th>Stock</th>{cols.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>
    {report.rows.map(r=><tr key={r.symbol}><th scope="row"><Link className="d-name" href={"/stocks/"+encodeURIComponent(r.symbol)} prefetch={false}><CompanyLogo symbol={r.symbol} size={32}/><b>{r.symbol}</b></Link>
     <div className="d-note">{(r.changePct>=0?"+":"−")+Math.abs(r.changePct).toFixed(1)}% on {day(r.pickedOn)}</div></th>
     {r.status!=="running"?<td colSpan={cols.length}>{r.note}</td>:<>
      <td><Money side={r.grok} capital={report.capital} orders={r.orders} rule="grok"/></td>
      <td><Money side={r.gemini} capital={report.capital} orders={r.orders} rule="gemini"/></td>
      {SIGNAL_STRATEGIES.map(s=><td key={s}><SignalText cell={r.signals![s]} asOpen={Boolean(live?.date)}/></td>)}</>}
    </tr>)}
   </tbody></table></div>}
 </div>;
}
export function MoversPanel(){
 const [state,setState]=useState<State>({kind:"loading"});
 useEffect(()=>{
  let alive=true;
  const tick=()=>void fetchMovers().then(next=>{if(alive)setState(prev=>next.kind==="error"&&prev.kind==="ok"?prev:next);});
  tick();const timer=setInterval(tick,60_000);
  return()=>{alive=false;clearInterval(timer);};
 },[]);
 if(state.kind==="loading"||state.kind==="hidden")return null;
 if(state.kind==="error")return <p className="d-note">{state.message}</p>;
 return <MoversCard report={state.report} live={state.live}/>;
}
