"use client";
import { useCurrency } from "./currency";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { ActualInvestment } from "@/lib/actual-investment";
import type { AlpacaQuote } from "@/lib/market/alpaca";
import { valueInvestment } from "@/lib/investment-valuation";
import styles from "./paper-portfolio.module.css";
const show = (v:unknown) => v === null || v === undefined || v === "" ? "Unavailable" : String(v);
function originalCurrency(v:unknown,c:unknown) { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) && (c === "KES" || c === "USD") ? new Intl.NumberFormat("en-KE",{style:"currency",currency:c}).format(n) : show(v); }
function percent(v:unknown) { return v == null || v === "" ? "Unavailable" : show(v)+"%"; }
export function MyInvestment() {
  const {currency: displayCurrency,format,rate}=useCurrency();
  function currency(v:unknown,c:unknown){if(v==null||v===""||!Number.isFinite(Number(v))) return show(v); if(c==="USD") return format(Number(v)); if(c==="KES"&&displayCurrency==="USD") return rate?format(Number(v)/rate.rate):"USD unavailable"; return originalCurrency(v,c);}

  const [data,setData] = useState<ActualInvestment|null>(null);
  const [message,setMessage] = useState("Checking private connection…");
  const [revision,setRevision] = useState(0);
  const [quotes,setQuotes] = useState<Record<string,AlpacaQuote>>({});
  const [priceTime,setPriceTime] = useState<string|null>(null);
  const [priceMessage,setPriceMessage] = useState("Waiting for independent prices.");
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if(pending || document.hidden) return;
      pending=true;
      try {
        const response=await fetch("/api/account?view=investment",{cache:"no-store",credentials:"same-origin",signal:controller.signal});
        const value=await response.json();
        if(!response.ok) throw new Error(typeof value.error==="string"?value.error:"Connection unavailable.");
        if(!controller.signal.aborted){setData(value);setMessage("");}
      } catch(error) {
        if(!controller.signal.aborted){setData(null);setMessage(error instanceof Error?error.message:"Connection unavailable.");}
      } finally {pending=false;}
    }
    void refresh();
    const interval=window.setInterval(refresh,300_000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{controller.abort();clearInterval(interval);document.removeEventListener("visibilitychange",refresh);};
  },[revision]);
  const ready = Boolean(data);
  const tickerKey = JSON.stringify([...new Set((data?.holdings??[]).map(row=>typeof row.ticker==="string"?row.ticker.trim().toUpperCase():"").filter(t=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(t)))].sort());
  useEffect(()=>{
    if(!ready) return;
    const controller=new AbortController();
    let pending=false;
    async function refresh(){
      if(pending || document.hidden) return;
      pending=true;
      try {
        const response=await fetch("/api/account",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"investment-quotes",symbols:JSON.parse(tickerKey)}),cache:"no-store",credentials:"same-origin",signal:controller.signal});
        const value=await response.json();
        if(!response.ok || !value.quotes || typeof value.retrievedAt!=="string"){
          if(!controller.signal.aborted && (response.status===401 || response.status===403))setData(null);
          throw new Error("Independent market data unavailable.");
        }
        if(!controller.signal.aborted){setQuotes(value.quotes);setPriceTime(value.retrievedAt);setPriceMessage("");}
      }catch{
        if(!controller.signal.aborted){setQuotes({});setPriceTime(null);setPriceMessage("Independent market prices unavailable.");}
      }finally{pending=false;}
    }
    void refresh();
    const interval=window.setInterval(refresh,60_000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{controller.abort();clearInterval(interval);document.removeEventListener("visibilitychange",refresh);};
  },[ready,revision,tickerKey]);
  const valuation = data ? valueInvestment(data.holdings,quotes) : null;
  const o = data?.overview;
  return <div className={styles.page}>
    <header className={styles.heading}><div><p className="eyebrow">Actual investments · Private</p><h1>My Investment</h1><p className="muted">Your Google Finance portfolio, separate from paper trading.</p></div><span className="studio-chip" data-tone="info">Read only</span></header>
    <div className="flex flex-wrap gap-2"><button className="control" onClick={()=>{setData(null);setQuotes({});setPriceTime(null);setMessage("Checking private connection…");setRevision(n=>n+1);}}>Refresh</button><Link className="control" href="/account">Account &amp; sync</Link></div>
    {message && <section className={styles.startCard}><div><h2>Private portfolio connection</h2><p role="status">{message}</p><p className="muted">Sign in with your authorized workspace account. No simulated balances or sample holdings are displayed here.</p></div></section>}
    {data && o && valuation && <>
      <div className={styles.summary}>{[["Estimated current value",currency(valuation.total,"USD")],["Estimated daily change",currency(valuation.dailyChange,"USD")],["Estimated daily return",percent(valuation.dailyReturn)],["Original purchases",currency(o.purchase_totals_usd,"USD")]].map(([label,value],i)=><div key={label} className={styles.total} data-emphasis={i===0}><p>{label}</p><strong>{value}</strong></div>)}</div>
      <p className="muted text-sm">Independent prices: Alpaca IEX · Refresh: every minute while visible · Last request: {show(priceTime)} · Covered positions: {valuation.covered}/{data.holdings.length}. {priceMessage} Estimates use displayed quantities, which may be rounded. An uncovered holding prevents a full valuation.</p>
      <p className="muted text-sm">Google snapshot value: {currency(o.portfolio_value,o.reporting_currency)} · Source: {show(o.source)} · Last sync: {show(o.retrieved_at_utc)} · Quote time: {show(o.quote_as_of_utc)} · Status: {show(o.status)}</p>
      <section className="panel"><div className={styles.cardHead}><div><p className="eyebrow">Actual positions</p><h2 className={styles.title}>Holdings</h2></div></div><div className={styles.tableWrap}><table className={styles.holdingsTable}><thead><tr>{["Company","Shares","Independent price "+displayCurrency,"Estimated value "+displayCurrency,"Quote timestamp","Google value "+displayCurrency+" (snapshot)","Google gain/loss "+displayCurrency+" (snapshot)","Google return (snapshot)","Average price "+displayCurrency,"Purchase cost "+displayCurrency].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.holdings.map((r,i)=><tr key={String(r.holding_key??i)}><th scope="row">{show(r.ticker)} · {show(r.company)}<small className="block muted">{show(r.exchange)}</small></th><td>{show(r.shares_displayed)}</td><td>{currency(valuation.positions[i].price,"USD")}</td><td>{currency(valuation.positions[i].value,"USD")}</td><td>{show(valuation.positions[i].asOf)}</td><td>{currency(r.market_value_kes,"KES")}</td><td>{currency(r.gain_loss_kes,"KES")}</td><td>{percent(r.return_pct_points)}</td><td>{currency(r.avg_purchase_price_usd,"USD")}</td><td>{currency(r.purchase_cost_usd,"USD")}</td></tr>)}</tbody></table></div></section>
      <section className="panel"><div className={styles.cardHead}><h2 className={styles.title}>Transactions</h2></div><div className={styles.tableWrap}><table className={styles.holdingsTable}><thead><tr>{["Date","Ticker","Action","Shares","Price "+displayCurrency,"Total "+displayCurrency].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.transactions.map((r,i)=><tr key={String(r.transaction_key??i)}><td>{show(r.transaction_date)}</td><th scope="row">{show(r.ticker)}</th><td>{show(r.action)}</td><td>{show(r.shares_displayed)}</td><td>{currency(r.price_usd,"USD")}</td><td>{currency(r.total_usd,"USD")}</td></tr>)}</tbody></table></div></section>
      <section className="panel"><div className={styles.cardHead}><h2 className={styles.title}>Performance history</h2></div><div className={styles.tableWrap}><table className={styles.holdingsTable}><thead><tr><th>Retrieved at</th><th>Portfolio value</th><th>Daily change</th><th>Daily return</th></tr></thead><tbody>{data.history.slice(-30).reverse().map((r,i)=><tr key={i}><td>{show(r.retrieved_at_utc)}</td><td>{currency(r.portfolio_value,r.currency)}</td><td>{currency(r.daily_change,r.currency)}</td><td>{percent(r.daily_change_pct_points)}</td></tr>)}</tbody></table></div></section>
      <p className="muted text-sm">Original purchase totals are not necessarily remaining cost basis. Displayed shares may be rounded. IEX is a single-exchange feed; prices may remain unchanged or differ from Google Finance, especially outside regular sessions. Only held ticker symbols are sent to Alpaca for price lookup; unsupported or unpriced holdings remain unavailable. Ownership updates are checked every five minutes while visible and depend on the hourly sheet synchronization. No trading or money movement is available.</p>
    </>}
  </div>;
}
