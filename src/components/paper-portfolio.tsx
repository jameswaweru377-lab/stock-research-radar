"use client";
import Link from "next/link";
import {useSessionQuoteReading} from "./use-session-quotes";
import {usePaperMarket,usePaperQuoteSymbols} from "./use-paper-session";
import {normalizeSymbol} from "../lib/data/symbol";
import {prepareQuotedPaperOrder,confirmQuotedPaperOrder,maximumQuotedPurchase} from "../lib/market/quoted-paper-order";
import { useCurrency } from "./currency";

import { useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { CompanyLogo } from "./company-logo";
import { SourceBadge } from "./source-badge";
import {
  approveOrder, createPortfolio, paperLimits, paperSectors, parseCents, parseShares, portfolioMetrics, shareValueCents,
  proposeOrder, readPortfolio, setKillSwitch, updateMark, writePortfolio, portfolioStorageKey,
  type OrderInput, type Outcome, type Portfolio, type PortfolioEvent, type Proposal,
} from "@/lib/paper-portfolio";
import styles from "./paper-portfolio.module.css";
import { WorkspaceChart } from "./workspace-chart";

const changeEvent = "radar:paper-portfolio";
const serverSnapshot = Symbol("server");
const unavailableSnapshot = Symbol("unavailable");
type StorageSnapshot = string | null | typeof serverSnapshot | typeof unavailableSnapshot;
const utc = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const now = () => new Date().toISOString();
const atText = (at: string) => utc.format(new Date(at)) + " UTC";

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(changeEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(changeEvent, listener);
  };
}
function getSnapshot(): StorageSnapshot {
  try { return window.localStorage.getItem(portfolioStorageKey); }
  catch { return unavailableSnapshot; }
}
const getServerSnapshot = (): StorageSnapshot => serverSnapshot;

type Draft = { side: OrderInput["side"]; symbol: string; sector: string; quantity: string; price: string; fee: string };
const initialDraft: Draft = { side: "buy", symbol: "", sector: "", quantity: "", price: "", fee: "0.00" };
type Notice = { type: "error" | "success"; message: string } | null;

function eventLabel(event: PortfolioEvent, usd: (cents:number)=>string) {
  switch (event.kind) {
    case "start": return ["Ledger initialized", usd(event.cashCents) + " virtual cash"];
    case "fill": return [
      (event.order.side === "buy" ? "Simulated buy" : "Simulated sell") + " · " + event.order.symbol,
      event.order.quantity + " shares at " + usd(event.order.priceCents) + " · fee " + usd(event.order.feeCents),
    ];
    case "mark": return ["Hypothetical mark · " + event.symbol, usd(event.priceCents) + " per share"];
    case "kill": return ["Kill switch " + (event.enabled ? "activated" : "released"), event.enabled ? "All simulated orders blocked" : "Other risk controls remain in force"];
  }
}

export function PaperPortfolio({initialSymbol=""}:{initialSymbol?:string}={}) {
  const {format}=useCurrency();
  const usd=(cents:number)=>format(cents/100);
  const raw = useSyncExternalStore<StorageSnapshot>(subscribe, getSnapshot, getServerSnapshot);
  const read = useMemo(() => {
    if (raw === serverSnapshot) return { status: "loading" as const };
    if (raw === unavailableSnapshot) return { status: "unavailable" as const };
    return readPortfolio({ getItem: () => raw, setItem: () => {} });
  }, [raw]);
  const portfolio = read.status === "ready" ? read.portfolio : null;
  const [quoteSymbol,setQuoteSymbol]=useState(initialSymbol);
  const [symbolInput,setSymbolInput]=useState(initialSymbol);
  const [side,setSide]=useState<"buy"|"sell">("buy");
  const [quantity,setQuantity]=useState("1");
  const [quotedProposal,setQuotedProposal]=useState<Proposal|null>(null);
  const [quotedNotice,setQuotedNotice]=useState<Notice>(null);
  const paperSymbols=usePaperQuoteSymbols(portfolio);
  const {quotes,checkedAt}=useSessionQuoteReading([quoteSymbol,...paperSymbols],60_000);
  const quote=quotes[quoteSymbol];
  const market=usePaperMarket(portfolio,quotes,checkedAt);
  const display=market.display;
  const currentEquity=display?.equityCents??null;
  const currentMarketValue=currentEquity!==null&&portfolio?currentEquity-portfolio.cashCents:null;
  const [chartMode,setChartMode]=useState<"today"|"ledger">("today");
  const amount=(c:number|null)=>c===null?"Unavailable":usd(c);
  const signed=(c:number|null)=>c===null?"Unavailable":(c>0?"+":"")+usd(c);
  const percent=(n:number|null)=>n===null?"Unavailable":(n>0?"+":"")+n.toFixed(2)+"%";
  const tone=(n:number|null)=>n===null||n===0?undefined:n>0?"positive":"negative";
  const maximum=useMemo(()=>portfolio&&quote?maximumQuotedPurchase(portfolio,quoteSymbol,quote,new Date(checkedAt)):null,[portfolio,quote,quoteSymbol,checkedAt]);
  const parsedQuantity=parseShares(quantity);
  const quoteTradable=quote?.status==="current"&&quote.session==="regular"&&quote.feed==="iex"&&quote.priceKind==="last-trade";
  const estimatedCents=quoteTradable&&quote&&parsedQuantity!==null?shareValueCents(parsedQuantity,Math.round(quote.price*100)):null;
  const [startingCash, setStartingCash] = useState("1000.00");
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [markSymbol, setMarkSymbol] = useState("");
  const [markPrice, setMarkPrice] = useState("");
  const [visibleEvents, setVisibleEvents] = useState(10);

  function showError(message: string) {
    setNotice({ type: "error", message });
  }

  function persist(result: Outcome<Portfolio>, message: string) {
    if (!result.ok) { showError(result.error); return false; }
    if (!writePortfolio(result.value)) {
      showError("The local ledger could not be saved or changed in another tab. No new action was recorded here.");
      return false;
    }
    window.dispatchEvent(new Event(changeEvent));
    setNotice({ type: "success", message });
    setProposal(null);
    setQuotedProposal(null);
    return true;
  }

  function currentLedger() {
    const latest = readPortfolio();
    if (latest.status === "ready") return latest.portfolio;
    showError("The local ledger is unavailable. Refresh this page before continuing.");
    return null;
  }

  function startLedger(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const latest = readPortfolio();
    if (latest.status !== "empty") { showError("A ledger exists or storage is unavailable. Refresh this page."); return; }
    const cents = parseCents(startingCash);
    if (cents === null) { showError("Enter a USD amount with no more than two decimal places."); return; }
    persist(createPortfolio(cents, now()), "Virtual cash ledger initialized. No actual funds were moved.");
  }

  function changeDraft<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft(current => ({ ...current, [key]: value }));
    setProposal(null);
    setNotice(null);
  }

  function reviewOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProposal(null);
    const latest = currentLedger();
    if (!latest) return;
    const quantity = parseShares(draft.quantity);
    const priceCents = parseCents(draft.price);
    const feeCents = parseCents(draft.fee);
    if (quantity === null || priceCents === null || feeCents === null) {
      showError("Use positive shares (up to four decimals) and USD amounts with up to two decimal places.");
      return;
    }
    const knownSector = latest.positions.find(position => position.symbol === draft.symbol.trim().toUpperCase())?.sector;
    const result = proposeOrder(latest, { side: draft.side, symbol: draft.symbol, sector: knownSector ?? draft.sector, quantity, priceCents, feeCents });
    if (!result.ok) { showError(result.error); return; }
    setProposal(result.value);
    setNotice({ type: "success", message: "Proposal passed the local risk checks. Review the terms before confirming a simulated fill." });
  }

  function confirmOrder() {
    if (!proposal) return;
    const latest = currentLedger();
    if (!latest) return;
    if (persist(approveOrder(latest, proposal, now()), "Simulated fill recorded in this browser. No order was submitted anywhere.")) {
      setDraft(initialDraft);
    }
  }

  function loadQuote(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const symbol=normalizeSymbol(symbolInput);
    setQuotedProposal(null);
    if(!symbol){setQuotedNotice({type:"error",message:"Enter a supported ticker symbol."});return;}
    setQuoteSymbol(symbol);setSymbolInput(symbol);setQuotedNotice(null);setNotice(null);
  }
  function reviewQuoted(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setQuotedProposal(null);setQuotedNotice(null);
    if(normalizeSymbol(symbolInput)!==quoteSymbol||!quoteSymbol){
      setQuotedNotice({type:"error",message:"Load the quote for your selected ticker first."});return;
    }
    const latest=readPortfolio();
    if(latest.status!=="ready"){setQuotedNotice({type:"error",message:"The local ledger is unavailable. Refresh before continuing."});return;}
    const result=prepareQuotedPaperOrder(latest.portfolio,quoteSymbol,side,quantity,quote,new Date());
    if(!result.ok){setQuotedNotice({type:"error",message:result.error});return;}
    setQuotedProposal(result.value);setNotice(null);
    setQuotedNotice({type:"success",message:"Order reviewed. Check the terms and confirm below."});
  }
  function confirmQuoted(){
    if(!quotedProposal)return;
    const latest=readPortfolio();
    if(latest.status!=="ready"){setQuotedNotice({type:"error",message:"The local ledger is unavailable. Refresh before continuing."});return;}
    const result=confirmQuotedPaperOrder(latest.portfolio,quotedProposal,quotes[quotedProposal.order.symbol],new Date());
    if(!result.ok){setQuotedProposal(null);setQuotedNotice({type:"error",message:result.error});return;}
    if(!writePortfolio(result.value)){setQuotedNotice({type:"error",message:"The ledger could not be saved or changed in another tab. Review again."});setQuotedProposal(null);return;}
    window.dispatchEvent(new Event(changeEvent));
    setQuotedProposal(null);setProposal(null);setQuantity("1");setNotice(null);
    setQuotedNotice({type:"success",message:"Paper order recorded. No real trade or money moved."});
  }

  function toggleKill() {
    const latest = currentLedger();
    if (!latest) return;
    const enabled = !latest.killSwitch;
    persist(setKillSwitch(latest, enabled, now()), enabled ? "Kill switch activated. All simulated orders are blocked." : "Kill switch released. Drawdown and concentration limits still apply.");
  }

  function submitMark(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const latest = currentLedger();
    if (!latest) return;
    const cents = parseCents(markPrice);
    if (cents === null) { showError("Enter a hypothetical USD mark with up to two decimal places."); return; }
    if (persist(updateMark(latest, markSymbol, cents, now()), "Hypothetical mark saved and drawdown recalculated.")) setMarkPrice("");
  }

  const metrics = portfolio ? portfolioMetrics(portfolio) : null;
  const held = portfolio?.positions.find(position => position.symbol === draft.symbol.trim().toUpperCase());
  const proposalStale = proposal && portfolio && (proposal.revision !== portfolio.events.length || proposal.ledgerStartedAt !== portfolio.events[0].at || portfolio.killSwitch);

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <div>
          <p className="eyebrow">Simulation workspace · USD</p>
          <h1>Paper portfolio</h1>
          <p className="muted">Practice the mechanics of cash-funded, long-only portfolios using verified current-session IEX quotes and explicit simulated approvals.</p>
        </div>
        <div className="flex flex-wrap gap-2"><span className="studio-chip" data-tone="warning">Live trading disabled</span><span className="studio-chip" data-tone="info">Long-only</span><span className="studio-chip" data-tone="info">{paperLimits.drawdownPercent}% drawdown threshold</span></div>
      </header>
      <section className={styles.disclosure} aria-label="Simulation scope">
        <div className={styles.disclosureIcon} aria-hidden="true">!</div>
        <div>
          <strong>No real trades or funds</strong>
          <p>Quick paper orders use verified regular-session IEX prices and assume zero fees. Advanced manual simulation accepts hypothetical inputs. Nothing connects to a broker. The ledger and risk controls live in this browser only; clearing its storage removes them.</p>
        </div>
      </section>
      {notice && <p className={styles.notice} data-tone={notice.type} role={notice.type === "error" ? "alert" : "status"}>{notice.message}</p>}
      {read.status === "loading" && <p className="panel p-5 muted" role="status">Loading the browser-local ledger…</p>}
      {(read.status === "invalid" || read.status === "unavailable") && (
        <section className="panel p-5" aria-labelledby="storage-heading">
          <h2 id="storage-heading" className={styles.title}>Ledger unavailable</h2>
          <p className="muted">{read.status === "invalid" ? "Stored ledger data failed validation. Its original data has not been overwritten." : "Browser storage is blocked or unavailable."} Simulation actions are disabled until a valid local ledger is accessible.</p>
        </section>
      )}
      {read.status === "empty" && (
        <section className={styles.startCard} aria-labelledby="initialize">
          <div>
            <p className="eyebrow">Start with virtual cash</p>
            <h2 id="initialize">Initialize your simulation</h2>
            <p className="muted">Choose a hypothetical starting balance between $0.01 and $1,000,000. This initializes a new local ledger, not a deposit or transfer.</p>
          </div>
          <form onSubmit={startLedger} className={styles.initForm}>
            <label className={styles.field}>Virtual starting cash (USD)<input className="control" inputMode="decimal" value={startingCash} onChange={e => setStartingCash(e.target.value)} maxLength={12} required /></label>
            <button className="action" type="submit">Initialize virtual cash</button>
          </form>
        </section>
      )}
      {portfolio && metrics && (
        <>
          <section className={styles.summary} aria-label="Paper portfolio totals">
            <div className={styles.total} data-emphasis="true"><p>{display?.kind==="last-observed"?"Last observed equity":"Current paper equity"}</p><strong>{amount(currentEquity)}</strong><small>{display?.kind==="last-observed"?"Not live · last complete observation":"Cash + verified market value"}</small></div>
            <div className={styles.total}><p>Virtual cash</p><strong>{usd(portfolio.cashCents)}</strong><small>Available to simulate</small></div>
            <div className={styles.total}><p>{display?.kind==="last-observed"?"Last observed holdings":"Current holdings value"}</p><strong>{amount(currentMarketValue)}</strong><small>{portfolio.positions.length} open {portfolio.positions.length === 1 ? "position" : "positions"}</small></div>
            <div className={styles.total}><p>Simulated fees</p><strong>{usd(metrics.totalFeesCents)}</strong><small>Fees deducted from cash</small></div>
          </section>

          <section className="panel studio-card" aria-label="Paper portfolio market performance">
            <div className="studio-card-title"><div><h2>Today’s US session</h2><p className="studio-meta">{display?.kind==="last-observed"?"Last complete observation; not live.":market.value?.sessionOpen?"IEX quotes checked every minute while visible.":"US session closed · auto refresh paused."} {display?.at?"Checked "+atText(display.at)+".":""}</p></div><span className="studio-chip">{market.value?.covered??0}/{portfolio.positions.length} holdings covered</span></div>
            <dl className="studio-stat-grid">
              <div><dt>Today’s simulated P/L</dt><dd className="studio-numeric" data-tone={tone(display?.dayChangeCents??null)}>{signed(display?.dayChangeCents??null)} · {percent(display?.dayReturnPercent??null)}</dd></div>
              <div><dt>Profit / loss since start</dt><dd className="studio-numeric" data-tone={tone(display?.gainCents??null)}>{signed(display?.gainCents??null)} · {percent(display?.returnPercent??null)}</dd></div>
              <div><dt>Recorded ledger equity</dt><dd>{usd(metrics.equityCents)}</dd></div>
            </dl>
            <p className="studio-meta">Daily P/L compares current simulated cash and holdings with the preceding close, or your starting cash if the ledger was created today. This accounts for today’s simulated purchases and sales. Missing quotes are never replaced by a stale mark.</p>
          </section>
          <section className="panel studio-card" aria-labelledby="quick-paper-order">
            <div className="studio-card-title"><div><h2 id="quick-paper-order">Buy or sell paper shares</h2><p className="muted text-sm">Choose a company, enter shares, review, then confirm. No real trade.</p></div><Link href="/market-analysis" className="control">Browse US market</Link></div>
            <form onSubmit={loadQuote} className="flex flex-wrap items-end gap-2">
              <label className={styles.field}>Ticker<input className="control" value={symbolInput} onChange={e=>{setSymbolInput(e.target.value);setQuotedProposal(null);setQuotedNotice(null);}} placeholder="e.g. NVDA" maxLength={10} required/></label>
              <button type="submit" className="control">Load quote</button>
            </form>
            {quoteSymbol&&<div className="studio-card-title"><div><strong><CompanyLogo symbol={quoteSymbol} size={28}/> {quoteSymbol}</strong><p className="studio-meta">{quote?<> {quote.priceKind==="indicative-midpoint"?(quote.feed==="overnight"?"Overnight indicative midpoint":"Delayed SIP indicative midpoint"):quote.feed==="iex"?"Alpaca IEX trade":quote.feed==="delayed_sip"?"Delayed SIP trade":"Market data"} · {atText(quote.asOf)} · {quote.changePercent===null?"Change unavailable":"Change "+(quote.changePercent>0?"+":"")+quote.changePercent.toFixed(2)+"%"}{quote.status==="stale"?" · Stale":""}</>:"Verified market quote unavailable. Orders require a fresh regular-session IEX trade."}</p></div><strong>{quote?format(quote.price):"Unavailable"}</strong></div>}
            <form onSubmit={reviewQuoted} className={styles.orderForm}>
              <label className={styles.field}>Action<select className="control" value={side} onChange={e=>{setSide(e.target.value==="sell"?"sell":"buy");setQuotedProposal(null);setQuotedNotice(null);}}><option value="buy">Buy</option><option value="sell">Sell</option></select></label>
              <label className={styles.field}>Number of shares<input className="control" inputMode="decimal" value={quantity} onChange={e=>{setQuantity(e.target.value);setQuotedProposal(null);setQuotedNotice(null);}} maxLength={12} placeholder="e.g. 0.4"/></label>
              <p className={styles.formHint}>Whole or fractional shares (up to four decimal places). Estimated order value: {estimatedCents!==null&&Number.isFinite(estimatedCents)?usd(estimatedCents):"Unavailable"} · Assumed fees: {format(0)}.</p>
              {side==="buy"&&maximum!==null&&<div className={styles.formHint}><strong>Maximum within your current risk limits: {maximum.toFixed(4).replace(/\.?0+$/,"")} shares.</strong> {maximum>0&&<button type="button" className="control ml-2" onClick={()=>{setQuantity(String(maximum));setQuotedProposal(null);setQuotedNotice(null);}}>Use maximum</button>}</div>}
              {side==="sell"&&<p className={styles.formHint}>Available to sell: {portfolio.positions.find(p=>p.symbol===quoteSymbol)?.quantity??0} shares.</p>}
              {quotedNotice&&<p role={quotedNotice.type==="error"?"alert":"status"} className={styles.notice+" "+styles.formHint} data-tone={quotedNotice.type}>{quotedNotice.message}</p>}
              <button type="submit" className="action" >Review paper {side}</button>
            </form>
            {quotedProposal&&<div className={styles.review}><h3>Review paper {quotedProposal.order.side}</h3><dl>
              <div><dt>Company</dt><dd>{quotedProposal.order.symbol}</dd></div>
              <div><dt>Shares × price</dt><dd>{quotedProposal.order.quantity} × {usd(quotedProposal.order.priceCents)}</dd></div>
              <div><dt>Order value</dt><dd>{usd(quotedProposal.grossCents)}</dd></div>
              <div><dt>Cash after fill</dt><dd>{usd(quotedProposal.cashAfterCents)}</dd></div>
            </dl><p className="muted text-xs">The quote and risk checks are verified again at confirmation. No broker connection.</p><div className={styles.reviewActions}><button type="button" className="control" onClick={()=>{setQuotedProposal(null);setQuotedNotice(null);}}>Cancel</button><button type="button" className="action"  onClick={confirmQuoted}>Confirm paper {quotedProposal.order.side}</button></div></div>}
            <p className="studio-meta">Paper orders update the ledger only after confirmation. Market valuation is read-only; recorded risk marks change only via a ledger event.</p>
          </section>

          <div className="studio-grid" data-layout="chart-risk">
            <section className="panel studio-card" aria-labelledby="paper-curve">
              <div className="studio-card-title"><h2 id="paper-curve">Portfolio equity history</h2><span className="studio-chip" data-tone="info">{chartMode==="today"?"US session observations":"Hypothetical ledger"}</span></div><div className="studio-range flex gap-2" role="group" aria-label="Paper chart period"><button type="button" className={chartMode==="today"?"action":"control"} aria-pressed={chartMode==="today"} onClick={()=>setChartMode("today")}>Today</button><button type="button" className={chartMode==="ledger"?"action":"control"} aria-pressed={chartMode==="ledger"} onClick={()=>setChartMode("ledger")}>Recorded ledger</button></div>
              <dl className="studio-stat-grid">
                <div><dt>Starting equity</dt><dd>{usd(portfolio.events[0].equityAfterCents)}</dd></div>
                <div><dt>{chartMode==="today"?"Live return vs start":"Recorded return vs start"}</dt><dd>{chartMode==="today"?percent(display?.returnPercent??null):portfolio.events[0].equityAfterCents > 0 ? ((metrics.equityCents / portfolio.events[0].equityAfterCents - 1) * 100).toFixed(2) + "%" : "Unavailable"}</dd></div>
                <div><dt>Benchmark return</dt><dd>Unavailable</dd><small>No aligned benchmark ledger</small></div>
              </dl>
              {chartMode==="today"?(market.points.length?<WorkspaceChart points={market.points} intraday label="Observed paper equity during today's US session (EAT)" format={format}/>:<p className="studio-empty">Waiting for a complete US-session price observation.</p>):<WorkspaceChart points={portfolio.events.map(event=>({date:event.at,value:event.equityAfterCents/100}))} label="Hypothetical equity after recorded ledger events (event order)" format={format}/> }
              <p className="studio-meta">{chartMode==="today"?"Only observed complete valuations, up to one point per minute in this browser. No invented earlier prices. Chart time is EAT.":"Event order, using recorded hypothetical marks and fills, including simulated fees. No benchmark line without aligned evidence."}</p>
            </section>
            <section className="panel" aria-labelledby="risk-heading">
              <div className={styles.cardHead}>
                <div><p className="eyebrow">Risk engine</p><h2 id="risk-heading" className={styles.title}>Risk controls</h2></div>
                <span className={styles.stateBadge} data-blocked={portfolio.killSwitch || portfolio.drawdownLatched}>{portfolio.killSwitch ? "All orders blocked" : portfolio.drawdownLatched ? "New exposure blocked" : "Limits active"}</span>
              </div>
              <div className={styles.riskContent}>
                <div className={styles.riskDrawdown}>
                  <p>Recorded drawdown from simulated peak</p>
                  <strong>{metrics.drawdownPercent.toFixed(2)}%</strong>
                  <div className={styles.drawdownTrack} role="img" aria-label={"Current drawdown " + metrics.drawdownPercent.toFixed(2) + "%; circuit breaker at 15%"}>
                    <span style={{ width: Math.min(100, metrics.drawdownPercent / paperLimits.drawdownPercent * 100) + "%" }} />
                  </div>
                  <small>Peak {usd(portfolio.peakCents)} · {paperLimits.drawdownPercent}% threshold</small>
                  {portfolio.drawdownLatched && <p className={styles.latched}>Circuit breaker latched. New buys remain blocked even if hypothetical prices recover.</p>}
                </div>
                <div className={styles.limits}>
                  <span><b>{paperLimits.positionPercent}%</b> Max position</span>
                  <span><b>{paperLimits.sectorPercent}%</b> Max sector</span>
                  <span><b>0×</b> Borrowing</span>
                </div>
                <p className="muted text-xs">Buy limits use projected equity after fees. A 15% drawdown latches new-exposure restrictions for this ledger, not a guarantee that losses stop at 15%. Sells remain possible unless the kill switch is active.</p>
                <div className={styles.killControl}>
                  <div><strong>Kill switch</strong><p className="muted text-xs">{portfolio.killSwitch ? "Active · all orders blocked" : "Inactive · other limits still apply"}</p></div>
                  <button type="button" className={portfolio.killSwitch ? "control" : styles.dangerButton} onClick={toggleKill}>{portfolio.killSwitch ? "Release switch" : "Activate switch"}</button>
                </div>
              </div>
            </section>

          </div>
          <details className="studio-details"><summary>Advanced manual order</summary><div className={styles.workspace}>
            <section className="panel" aria-labelledby="proposal-heading">
              <div className={styles.cardHead}><div><p className="eyebrow">Manual simulation</p><h2 id="proposal-heading" className={styles.title}>Propose an order</h2></div><SourceBadge status="demo" source="User-supplied hypothetical input" /></div>
              <form onSubmit={reviewOrder} className={styles.orderForm}>
                <label className={styles.field}>Order side<select className="control" value={draft.side} onChange={e => changeDraft("side", e.target.value === "sell" ? "sell" : "buy")}><option value="buy">Buy (increase exposure)</option><option value="sell">Sell (reduce exposure)</option></select></label>
                <label className={styles.field}>Ticker symbol<input className="control" value={draft.symbol} onChange={e => changeDraft("symbol", e.target.value)} placeholder="e.g. EXEL" maxLength={10} required /></label>
                <label className={styles.field}>User-supplied sector<select className="control" value={held?.sector ?? draft.sector} onChange={e => changeDraft("sector", e.target.value)} disabled={Boolean(held)} required><option value="">Select sector</option>{paperSectors.map(sector => <option key={sector}>{sector}</option>)}</select></label>
                <label className={styles.field}>Shares (fractional allowed)<input className="control" inputMode="decimal" value={draft.quantity} onChange={e => changeDraft("quantity", e.target.value)} placeholder="0.4" maxLength={12} required /></label>
                <label className={styles.field}>Hypothetical fill price (USD)<input className="control" inputMode="decimal" value={draft.price} onChange={e => changeDraft("price", e.target.value)} placeholder="0.00" maxLength={12} required /></label>
                <label className={styles.field}>Assumed fee (USD)<input className="control" inputMode="decimal" value={draft.fee} onChange={e => changeDraft("fee", e.target.value)} maxLength={12} required /></label>
                <p className={styles.formHint}>The fill price also becomes this symbol&apos;s hypothetical mark. This is manual simulation, not a sourced quote.</p>
                <button className="action" type="submit" disabled={portfolio.killSwitch || (portfolio.drawdownLatched && draft.side === "buy")}>Check limits and review</button>
              </form>
              {proposal && (
                <div className={styles.review} aria-labelledby="review-heading">
                  <h3 id="review-heading">Review simulated {proposal.order.side}</h3>
                  <dl>
                    <div><dt>Symbol / sector</dt><dd>{proposal.order.symbol} · {proposal.order.sector}</dd></div>
                    <div><dt>Shares × fill price</dt><dd>{proposal.order.quantity} × {usd(proposal.order.priceCents)}</dd></div>
                    <div><dt>Gross value</dt><dd>{usd(proposal.grossCents)}</dd></div>
                    <div><dt>Assumed fee</dt><dd>{usd(proposal.order.feeCents)}</dd></div>
                    <div><dt>Virtual cash after fill</dt><dd>{usd(proposal.cashAfterCents)}</dd></div>
                    <div><dt>Hypothetical equity after fill</dt><dd>{usd(proposal.equityAfterCents)}</dd></div>
                  </dl>
                  {proposalStale ? <p role="alert" className="muted">The ledger changed or orders are blocked. Review a new proposal.</p> : <p className="muted text-xs">Confirmation writes only a local audit entry. All risk controls are checked again before approval.</p>}
                  <div className={styles.reviewActions}>
                    <button type="button" className="control" onClick={() => { setProposal(null); setNotice(null); }}>Cancel</button>
                    <button type="button" className="action" disabled={Boolean(proposalStale)} onClick={confirmOrder}>Confirm simulated {proposal.order.side}</button>
                  </div>
                </div>
              )}
            </section>
          </div></details>

          <section className="panel" aria-labelledby="holdings-heading">
            <div className={styles.cardHead}>
              <div><p className="eyebrow">Simulated positions</p><h2 id="holdings-heading" className={styles.title}>Current holdings</h2><p className="muted text-xs">Current IEX prices and session moves, with recorded ledger marks shown separately.</p></div>
              <SourceBadge status="demo" source="Hypothetical marks supplied by the user" />
            </div>
            {portfolio.positions.length ? (
              <>
                <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Paper holdings table">
                  <table className={"data-table " + styles.holdingsTable}>
                    <thead><tr>{["Ticker / sector", "Shares", "Recorded mark", "Current price", "Current value", "Today’s US move", "Trade"].map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
                    <tbody>{portfolio.positions.map(position => {const livePosition=market.value?.positions.find(p=>p.symbol===position.symbol); return (
                      <tr key={position.symbol}>
                        <th scope="row"><CompanyLogo symbol={position.symbol} size={26}/> {position.symbol}<span className="muted block font-normal text-xs">{position.sector}</span></th><td>{position.quantity}</td><td>{usd(position.markCents)}</td><td>{amount(livePosition?.priceCents??null)}</td><td>{amount(livePosition?.valueCents??null)}</td><td className="studio-numeric" data-tone={tone(livePosition?.changePercent??null)}>{percent(livePosition?.changePercent??null)}</td><td><button type="button" className="control" onClick={()=>{setQuoteSymbol(position.symbol);setSymbolInput(position.symbol);setSide("sell");setQuantity(String(Math.min(1,position.quantity)));setQuotedProposal(null);setQuotedNotice(null);document.getElementById("quick-paper-order")?.scrollIntoView({block:"start"});}}>Sell</button></td>
                      </tr>
                    );})}</tbody>
                  </table>
                </div>
                <form className={styles.markForm} onSubmit={submitMark}>
                  <label className={styles.field}>Held symbol<select className="control" required value={markSymbol} onChange={e => setMarkSymbol(e.target.value)}><option value="">Select holding</option>{portfolio.positions.map(position => <option key={position.symbol}>{position.symbol}</option>)}</select></label>
                  <label className={styles.field}>New hypothetical mark (USD)<input className="control" value={markPrice} onChange={e => setMarkPrice(e.target.value)} inputMode="decimal" maxLength={12} placeholder="0.00" required /></label>
                  <button className="control" type="submit">Update hypothetical mark</button>
                </form>
                <div className={styles.sectors}>
                  <h3>Sector exposure</h3>
                  {metrics.sectorExposure.map(sector => <div key={sector.sector} className={styles.sectorRow}>
                    <span>{sector.sector}</span><div className={styles.sectorTrack} aria-hidden="true"><span style={{ width: Math.min(100, sector.percent) + "%" }} /></div><strong>{sector.percent.toFixed(1)}%</strong>
                  </div>)}
                  <p className="muted text-xs">Based on manual sector classifications and marks; market weights are not supplied.</p>
                </div>
              </>
            ) : <p className={styles.empty}>No simulated holdings yet. Review and approve a cash-funded paper order to add a position.</p>}
          </section>

          <section className="panel" aria-labelledby="ledger-heading">
            <div className={styles.cardHead}><div><p className="eyebrow">Local audit trail</p><h2 id="ledger-heading" className={styles.title}>Transaction history</h2><p className="muted text-xs">{portfolio.events.length} recorded simulation events · newest first</p></div></div>
            <div className={styles.eventList}>
              {portfolio.events.slice(-visibleEvents).reverse().map((event, index) => {
                const [label, detail] = eventLabel(event, usd);
                return <article className={styles.event} key={portfolio.events.length - index}>
                  <div className={styles.eventIcon} data-kind={event.kind} aria-hidden="true">{event.kind === "fill" ? "↔" : event.kind === "kill" ? "!" : event.kind === "mark" ? "≋" : "+"}</div>
                  <div><h3>{label}</h3><p>{detail}</p><time dateTime={event.at}>{atText(event.at)}</time></div>
                  <div className={styles.eventBalance}><strong>{usd(event.equityAfterCents)}</strong><span>Equity · {usd(event.cashAfterCents)} cash</span></div>
                </article>;
              })}
              {visibleEvents < portfolio.events.length && <button className="control" type="button" onClick={() => setVisibleEvents(count => count + 20)}>Show earlier audit events</button>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
