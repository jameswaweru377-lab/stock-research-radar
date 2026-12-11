"use client";
import { useCurrency } from "./currency";
import { useActualInvestment } from "./use-actual-investment";
import { valueInvestment } from "@/lib/investment-valuation";
import { syncFreshness } from "@/lib/investment-sync";
import styles from "./paper-portfolio.module.css";
const show = (v:unknown) => v === null || v === undefined || v === "" ? "Unavailable" : String(v);
function originalCurrency(v:unknown,c:unknown) { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) && (c === "KES" || c === "USD") ? new Intl.NumberFormat("en-KE",{style:"currency",currency:c}).format(n) : show(v); }
function percent(v:unknown) { return v == null || v === "" ? "Unavailable" : show(v)+"%"; }
export function MyInvestment() {
  const {currency: displayCurrency,format,rate}=useCurrency();
  function currency(v:unknown,c:unknown){if(v==null||v===""||!Number.isFinite(Number(v))) return show(v); if(c==="USD") return format(Number(v)); if(c==="KES"&&displayCurrency==="USD") return rate?format(Number(v)/rate.rate):"USD unavailable"; return originalCurrency(v,c);}

  const {data,message,quotes,priceTime,priceMessage,refresh}=useActualInvestment();
  const valuation = data ? valueInvestment(data.holdings,quotes) : null;
  const o = data?.overview;
  const sync = o ? syncFreshness(o.retrieved_at_utc, new Date()) : null;
  return <div className={styles.page}>
    <header className={styles.heading}><div><p className="eyebrow">Actual investments · Private</p><h1>My Investment</h1><p className="muted">Your Google Finance portfolio, separate from paper trading.</p></div><span className="studio-chip" data-tone="info">Read only</span></header>
    <div className="flex flex-wrap gap-2"><button className="control" onClick={refresh}>Refresh</button></div>
    {message && <section className={styles.startCard}><div><h2>Private portfolio connection</h2><p role="status">{message}</p><p className="muted">Your holdings remain private. No simulated balances or sample holdings are displayed here.</p></div></section>}
    {data && o && valuation && <>
      {sync?.stale && <p className={styles.notice} data-tone="error" role="status">{sync.message}</p>}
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
