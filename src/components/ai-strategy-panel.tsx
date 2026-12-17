"use client";
import {useState} from "react";
import {runAiStrategies,type AiStrategyReport} from "../lib/market/ai-strategies";
const pct=(n:number|null,signed=false)=>n===null?"Unavailable":(signed&&n>0?"+":"")+(n*100).toFixed(1)+"%";
export function AiStrategyPanel(){
 const [state,setState]=useState<"idle"|"loading"|"ok"|"error">("idle");
 const [report,setReport]=useState<AiStrategyReport|null>(null);
 const [message,setMessage]=useState("");
 async function run(){
  setState("loading");setReport(null);
  try{
   const response=await fetch("/api/market/cross-stock-history",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbols:["QQQ","SPY"]})});
   const data=await response.json();
   if(!response.ok||data.status!=="ok")throw new Error(typeof data.reason==="string"?data.reason:"Historical market data could not be loaded.");
   setReport(runAiStrategies(data.barsBySymbol.QQQ,data.barsBySymbol.SPY));setState("ok");
  }catch(e){setMessage(e instanceof Error?e.message:"Unavailable.");setState("error");}
 }
 return <section className="panel space-y-4 p-5" aria-labelledby="ai-strategy-title">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><p className="eyebrow">Ideas from an AI trading contest</p><h2 id="ai-strategy-title" className="text-xl font-semibold">Grok trend and Gemini buy-the-dip, ranked by Calmar ratio</h2></div>
   <button className="control" type="button" disabled={state==="loading"} onClick={()=>void run()}>{state==="loading"?"Running…":"Run on QQQ and SPY history"}</button>
  </div>
  <p className="muted text-sm">Calmar ratio is annual growth divided by the largest fall from a peak, so a higher number means more return for the pain. <b>Grok:</b> QQQ in three equal slices, each held while the close is above its 50, 150 or 200-day average. <b>Gemini:</b> SPY bought after a day closing in the bottom fifth of its range, sold after one or two sessions, with a stop 2.5 × the 20-day average range below entry. Signals use a completed close and trade at the next open.</p>
  {state==="error"&&<p role="status">{message}</p>}
  {report&&<>
   <div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Strategy</th><th>Total return</th><th>Annual growth</th><th>Largest fall</th><th>Calmar</th><th>Trades</th></tr></thead><tbody>
    {report.results.map(r=><tr key={r.id}><th>{r.label}</th><td>{pct(r.metrics.totalReturn,true)}</td><td>{pct(r.metrics.cagr,true)}</td><td>{pct(r.metrics.maxDrawdown)}</td><td>{r.metrics.calmar===null?"Unavailable":r.metrics.calmar.toFixed(2)}</td><td>{r.trades}</td></tr>)}
   </tbody></table></div>
   <ul className="space-y-1 text-sm">{report.verdicts.map(v=><li key={v.id}>{v.text}</li>)}</ul>
   <p className="muted text-xs">{report.from} to {report.to}. Alpaca IEX daily bars, split-adjusted, modeled cost {report.costBps / 100}% each way, no dividends, taxes or slippage, no leverage. The rules were fixed in advance and not tuned on this window, but it is a single short history and not a forecast or recommendation. The contest&apos;s published results used leverage and a different 2021–2026 window.</p>
  </>}
 </section>;
}
