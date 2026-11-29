"use client";
import {useState} from "react";
import type {priceReplay} from "../lib/studio/price-replay";
type Row=ReturnType<typeof priceReplay>;
export function PriceReplay(){
 const [state,setState]=useState<"idle"|"loading"|"ok"|"unavailable">("idle");
 const [rows,setRows]=useState<Row[]>([]);
 async function load(){
  setState("loading");
  try{
   const response=await fetch("/api/studio/price-replay",{cache:"no-store",signal:AbortSignal.timeout(57_000)});
   const data=await response.json();
   if(!response.ok||data.status!=="ok"||!Array.isArray(data.rows)||data.rows.length>40)throw Error();
   setRows(data.rows.filter((r:Row)=>r&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(r.symbol)&&["descriptive","no-signals","unavailable"].includes(r.status)&&Number.isInteger(r.signals)&&r.signals>=0&&[r.meanReturn,r.meanBenchmark,r.meanExcess].every(n=>n===null||Number.isFinite(n))));
   setState("ok");
  }catch{setRows([]);setState("unavailable");}
 }
 const pct=(n:number|null)=>n===null?"Unavailable":n.toFixed(2)+"%";
 return <section className="panel p-5 space-y-3"><div className="flex justify-between flex-wrap gap-2"><h2 className="text-xl font-semibold">Historical price-only replay</h2><button className="control" type="button" disabled={state==="loading"} onClick={()=>void load()}>{state==="loading"?"Checking…":"Run price replay"}</button></div>
 <p className="muted text-sm">Fixed rule: price above the 50-session average and stronger 63-session return than SPY. Enter at the next completed close, measure 20 matched sessions, then wait for another signal. Uses real IEX daily split-adjusted observations for current research symbols only.</p>
 <p className="muted text-xs">Descriptive price returns, no fees or dividends. Current-symbol selection introduces survivorship/selection bias. This is not a historical Durable v2.2 backtest or a trading recommendation.</p>
 {state==="unavailable"&&<p role="status">Historical evidence unavailable.</p>}
 {state==="ok"&&<div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Symbol</th><th>Matched windows</th><th>Mean return</th><th>Mean SPY</th><th>Mean excess</th></tr></thead><tbody>{rows.map(r=><tr key={r.symbol}><th>{r.symbol}</th><td>{r.status==="unavailable"?"Unavailable":r.signals}</td><td>{pct(r.meanReturn)}</td><td>{pct(r.meanBenchmark)}</td><td>{r.meanExcess===null?"Unavailable":r.meanExcess.toFixed(2)+" pp"}</td></tr>)}</tbody></table></div>}
 </section>
}
