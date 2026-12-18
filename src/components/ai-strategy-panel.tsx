"use client";
import {useState} from "react";
import {runAiStrategies,type AiStrategyReport} from "../lib/market/ai-strategies";
const pct=(n:number|null,signed=false)=>n===null?"Unavailable":(signed&&n>0?"+":"")+(n*100).toFixed(1)+"%";
const PRESETS=["NVDA","AAPL","MSFT","QQQ"];
// These 25 are bundled in the site code (owner-only error shown if blocked); the other stored symbols come from R2.
const STORED=["SPY","QQQ","NVDA","AAPL","MSFT","AMD","GOOGL","AMZN","META","TSLA","AVGO","JPM","XOM","JNJ","WMT","IWM","DIA","XLF","XLE","XLK","TLT","GLD","NFLX","MU","ORCL"];
export function AiStrategyPanel(){
 const [ticker,setTicker]=useState("NVDA");
 const [state,setState]=useState<"idle"|"loading"|"ok"|"error">("idle");
 const [report,setReport]=useState<AiStrategyReport|null>(null);
 const [message,setMessage]=useState("");
 const [stored,setStored]=useState(false);
 const [note,setNote]=useState("");
 async function run(raw:string){
  const symbol=raw.trim().toUpperCase();
  if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)){setMessage("Enter a US ticker such as NVDA.");setState("error");setReport(null);return;}
  setTicker(symbol);setState("loading");setReport(null);setNote("");
  try{
   // Any of the 962 stored symbols works; otherwise this falls through to the free feed.
   const sr=await fetch("/api/market/long-history-test?symbol="+symbol,{credentials:"same-origin"});
   const sd=await sr.json().catch(()=>({}));
   if(sr.ok&&sd.status==="ok"){setReport(sd.report);setStored(true);setNote("");setState("ok");return;}
   if(STORED.includes(symbol))throw new Error(typeof sd.reason==="string"?sd.reason:"Stored history could not be loaded.");
   setNote(symbol+" is not in the 15-year store (or it could not be read), so this uses about six years from the free feed.");
   // The history route needs two symbols, and SPY is always the comparison.
   const symbols=symbol==="SPY"?["SPY","QQQ"]:[symbol,"SPY"];
   const response=await fetch("/api/market/cross-stock-history",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbols})});
   const data=await response.json();
   if(!response.ok||data.status!=="ok")throw new Error(typeof data.reason==="string"?data.reason:"Historical market data could not be loaded.");
   const bars=data.barsBySymbol[symbol];
   if(!Array.isArray(bars)||bars.length<225)throw new Error("Not enough price history for "+symbol+". It needs about a year and a bit of trading days.");
   setReport(runAiStrategies(bars,data.barsBySymbol.SPY,symbol));setStored(false);setState("ok");
  }catch(e){setMessage(e instanceof Error?e.message:"Unavailable.");setState("error");}
 }
 return <section className="panel space-y-4 p-5" aria-labelledby="ai-strategy-title">
  <div><p className="eyebrow">Ideas from an AI trading contest</p><h2 id="ai-strategy-title" className="text-xl font-semibold">Try the Grok and Gemini rules on any stock</h2></div>
  <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();void run(ticker);}}>
   <label className="grid gap-1 text-sm">Stock ticker<input className="control" value={ticker} maxLength={10} autoCapitalize="characters" onChange={e=>setTicker(e.target.value.toUpperCase())}/></label>
   <button className="control" type="submit" disabled={state==="loading"}>{state==="loading"?"Running…":"Run test"}</button>
   <div className="flex flex-wrap gap-2" role="group" aria-label="Quick picks">{PRESETS.map(p=><button key={p} className="control" type="button" disabled={state==="loading"} onClick={()=>void run(p)}>{p}</button>)}</div>
  </form>
  <p className="muted text-sm">Calmar ratio is annual growth divided by the largest fall from a peak, so a higher number means more return for the pain. <b>Grok:</b> the stock is held in three equal slices, each while its close is above the 50, 150 or 200-day average. <b>Gemini:</b> buy after a day closing in the bottom fifth of its range, sell after one or two sessions, with a stop 2.5 × the 20-day average range below entry. Signals use a completed close and trade at the next open.</p>
  {state==="error"&&<p role="status">{message}</p>}
  {report&&<>
   {note&&<p className="muted text-sm">{note}</p>}
   <p className="text-sm font-medium">{report.plain}</p>
   <div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Strategy</th><th>Total return</th><th>Annual growth</th><th>Largest fall</th><th>Calmar</th><th>Trades</th></tr></thead><tbody>
    {report.results.map(r=><tr key={r.id}><th>{r.label}</th><td>{pct(r.metrics.totalReturn,true)}</td><td>{pct(r.metrics.cagr,true)}</td><td>{pct(r.metrics.maxDrawdown)}</td><td>{r.metrics.calmar===null?"Unavailable":r.metrics.calmar.toFixed(2)}</td><td>{r.trades}</td></tr>)}
   </tbody></table></div>
   <ul className="space-y-1 text-sm">{report.verdicts.map(v=><li key={v.id}>{v.text}</li>)}</ul>
   <p className="muted text-xs">{report.from} to {report.to}. {stored?"Stooq daily prices stored on this site (survivors only, so results lean optimistic), which include dividends,":"Alpaca IEX daily bars, split-adjusted,"} modeled cost {report.costBps / 100}% each way, no dividends, taxes or slippage, no leverage. The rules were fixed in advance and not tuned on this window, but it is one short history, not a forecast or a recommendation to buy or sell. The contest&apos;s published results used leverage and a different 2021–2026 window.</p>
  </>}
 </section>;
}
