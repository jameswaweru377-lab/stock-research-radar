"use client";
import Link from "next/link";
import {useSessionQuoteReading} from "./use-session-quotes";
import {usePaperMarket,usePaperQuoteSymbols} from "./use-paper-session";
import {normalizeSymbol} from "../lib/data/symbol";
import {prepareQuotedPaperOrder,confirmQuotedPaperOrder,maximumQuotedPurchase} from "../lib/market/quoted-paper-order";
import { useCurrency } from "./currency";

import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { CompanyLogo } from "./company-logo";
import { SourceBadge } from "./source-badge";
import { AreaLine } from "./area-line";
import { useCompanyNames } from "./use-company-names";
import { businessKind } from "../lib/business-color";
import { paperCosts } from "../lib/paper-costs";
import { shortCompanyName } from "../lib/market/company-name";
import {
  approveOrder, createPortfolio, paperLimits, paperSectors, parseCents, parseShares, portfolioMetrics, shareValueCents,
  proposeOrder, readPortfolio, setKillSwitch, updateMark, writePortfolio, portfolioStorageKey,
  type OrderInput, type Outcome, type Portfolio, type PortfolioEvent, type Proposal,
} from "@/lib/paper-portfolio";
import styles from "./paper-portfolio.module.css";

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

const day = (at: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", day: "numeric", month: "long" }).format(new Date(at));
/** S&P 500 fund (SPY) return from the last close before the record began to its latest close. Null when that close is not in the last year of data. */
function useBenchmarkReturn(startedAt: string | null) {
  const [reading, setReading] = useState<{ startedAt: string; value: number } | null>(null);
  useEffect(() => {
    if (!startedAt) return;
    const controller = new AbortController();
    void fetch("/api/market/overview-history?symbol=SPY&kind=daily&days=260", { cache: "no-store", signal: controller.signal }).then(response => response.ok ? response.json() : null).then((data: { status?: string; bars?: { timestamp: string; close: number }[] } | null) => {
      const bars = data?.status === "ok" ? data.bars ?? [] : [], before = bars.filter(bar => bar.timestamp.slice(0, 10) < startedAt.slice(0, 10)).at(-1), last = bars.at(-1);
      if (before && last && before.close > 0 && Number.isFinite(last.close) && !controller.signal.aborted) setReading({ startedAt, value: last.close / before.close - 1 });
    }).catch(() => {});
    return () => controller.abort();
  }, [startedAt]);
  return reading?.startedAt === startedAt ? reading.value : null;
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
  const [chartMode,setChartMode]=useState<"today"|"ledger">("ledger");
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

  const costs = useMemo(() => portfolio ? paperCosts(portfolio.events) : null, [portfolio]);
  const heldSymbols = portfolio?.positions.map(position => position.symbol) ?? [], companies = useCompanyNames(heldSymbols);
  const named = (symbol: string) => companies[symbol]?.name ? shortCompanyName(companies[symbol].name) : symbol;
  const startedAt = portfolio?.events[0].at ?? null, startCents = portfolio?.events[0].equityAfterCents ?? 0;
  const benchmark = useBenchmarkReturn(startedAt);
  const worth = (position: Portfolio["positions"][number]) => market.value?.positions.find(row => row.symbol === position.symbol)?.valueCents ?? shareValueCents(position.quantity, position.markCents);
  const total = portfolio ? portfolio.cashCents + portfolio.positions.reduce((sum, position) => sum + worth(position), 0) : 0;
  const shares = portfolio ? [...portfolio.positions].map(position => ({ position, percent: total ? worth(position) / total * 100 : 0 })).sort((a, b) => b.percent - a.percent) : [];
  const cashPercent = portfolio && total ? portfolio.cashCents / total * 100 : 0;
  const trades = portfolio ? portfolio.events.flatMap((event, index) => event.kind === "fill" ? [{ ...event, index }] : []).slice(-4).reverse() : [];
  const wins = costs?.sales.filter(sale => sale.gainCents > 0).length ?? 0, finished = costs?.sales.length ?? 0;
  const line = portfolio ? chartMode === "today" ? market.points.map(point => point.value) : [...portfolio.events.map(event => event.equityAfterCents / 100), ...(currentEquity === null ? [] : [currentEquity / 100])] : [];
  const openOrder = () => document.getElementById("quick-paper-order")?.scrollIntoView({ block: "start" });

  return <div className={"d-stack " + styles.page}>
      {notice && <p className={styles.notice} data-tone={notice.type} role={notice.type === "error" ? "alert" : "status"}>{notice.message}</p>}
      {read.status === "loading" && <p className="panel p-5 muted" role="status">Loading the browser-local ledger…</p>}
      {(read.status === "invalid" || read.status === "unavailable") && (
        <section className="panel p-5" aria-labelledby="storage-heading">
          <h2 id="storage-heading" className={styles.title}>Ledger unavailable</h2>
          <p className="muted">{read.status === "invalid" ? "Stored ledger data failed validation. Its original data has not been overwritten." : "Browser storage is blocked or unavailable."} Simulation actions are disabled until a valid local ledger is accessible.</p>
        </section>
      )}
      {read.status === "empty" && <section className={"d-hero " + styles.start} data-kind="good" aria-labelledby="initialize">
          <div><h1 id="initialize" className="d-h1">Practise with pretend money first</h1><p>Choose how much to start with, up to $1,000,000. You buy and sell at real prices, and nothing is deposited or traded.</p></div>
          <form onSubmit={startLedger} className={styles.initForm}>
            <label className={styles.field}>Starting cash in dollars<input className="control" inputMode="decimal" value={startingCash} onChange={e => setStartingCash(e.target.value)} maxLength={12} required /></label>
            <button className="action" type="submit">Start practising</button>
          </form>
        </section>}
      {portfolio && metrics && <>
        <header className={styles.top}>
          <div><h1 className={styles.topLabel}>Your practice portfolio</h1>
            <strong className="d-big">{amount(currentEquity)}</strong>
            <p className={styles.gain}>{trades.length === 0 ? "You have not bought anything yet." : display?.gainCents == null ? "Gain or loss is unavailable until every price is in." : <><b className={display.gainCents < 0 ? "d-down" : "d-up"}>{signed(display.gainCents)}</b> since {day(startedAt!)}.{benchmark !== null && benchmark !== 0 && <> The same money in the S&amp;P 500 would have made <b className={benchmark < 0 ? "d-down" : "d-up"}>{signed(Math.round(startCents * benchmark))}</b>.</>}</>}</p>
            {display?.dayChangeCents != null && <p className="d-note">{market.value?.sessionOpen ? "Today" : "Last session"}: {signed(display.dayChangeCents)}, {percent(display.dayReturnPercent ?? null)}</p>}
            <p className="d-note">{display?.kind === "last-observed" ? "Last complete reading, not live. " : ""}{display?.at ? "Checked " + atText(display.at) + ". " : ""}{market.value?.covered ?? 0} of {portfolio.positions.length} holdings have a price.</p>
            <div className="d-row"><button type="button" className="d-btn" onClick={openOrder}>+ New practice trade</button><Link className="d-btn" data-soft href="/paper-results">Results of my picks</Link></div></div>
          <div className={styles.curve}>
            <div className="d-tabs" role="group" aria-label="Chart period"><button type="button" aria-pressed={chartMode === "ledger"} onClick={() => setChartMode("ledger")}>Since the start</button><button type="button" aria-pressed={chartMode === "today"} onClick={() => setChartMode("today")}>Today</button></div>
            {line.length > 1 && trades.length > 0 ? <div className={line.at(-1)! < line[0] ? "d-down" : "d-up"}><AreaLine values={line} height={260} label={chartMode === "today" ? "Portfolio value seen in this browser during today’s session" : "Portfolio value after each recorded trade, then now"}/></div> : <p className={styles.waiting}>{chartMode === "today" ? "Today’s line appears once this page has seen a few prices." : "The line appears after your first trade."}</p>}
          </div>
        </header>
        <section className="d-col" aria-labelledby="money-map"><h2 id="money-map" className="d-h2">Where the money is</h2>
          <div className={styles.money}>{shares.map(({ position, percent: part }) => <div key={position.symbol} data-kind={businessKind(position.symbol, companies[position.symbol]?.sector ?? position.sector)} data-small={part < 8 || undefined} style={{ flexGrow: part }} title={named(position.symbol) + ", " + part.toFixed(1) + "%"}><span>{named(position.symbol)}</span><b>{part.toFixed(0)}%</b></div>)}
            {cashPercent > 0 && <div data-kind="good" data-small={cashPercent < 8 || undefined} style={{ flexGrow: cashPercent }} title={"Cash, " + usd(portfolio.cashCents)}><span>Cash, ready to use</span><div><b>{cashPercent.toFixed(0)}%</b>{cashPercent >= 25 && <small>{usd(portfolio.cashCents)}</small>}</div></div>}
            {!shares.length && <button type="button" className={styles.slot} onClick={openOrder}><span aria-hidden="true">+</span>Your first company goes here</button>}</div>
          <p className="d-note">{shares.length ? `${named(shares[0].position.symbol)} is the biggest holding, at ${shares[0].percent.toFixed(0)}% of the total. ` : "Everything is in cash. "}{usd(portfolio.cashCents)} is free to use.</p>
        </section>
        <div className={styles.columns}>
          <section className="d-col" aria-labelledby="holdings-heading"><h2 id="holdings-heading" className="d-h2">What you hold</h2>
            {portfolio.positions.length ? <div className="d-scroll" tabIndex={0} role="region" aria-label="Paper holdings table"><table className="d-table">
              <thead><tr><th scope="col">Company</th><th scope="col">Shares</th><th scope="col">Price</th><th scope="col">Worth</th><th scope="col">Today</th><th scope="col">Since you bought</th><th scope="col"><span className="sr-only">Trade</span></th></tr></thead>
              <tbody>{portfolio.positions.map(position => { const live = market.value?.positions.find(row => row.symbol === position.symbol), paid = costs?.averageCents[position.symbol], since = live?.priceCents != null && paid ? (live.priceCents / paid - 1) * 100 : null; return <tr key={position.symbol}>
                <th scope="row"><Link className="d-name" href={"/stocks/" + encodeURIComponent(position.symbol)}><CompanyLogo symbol={position.symbol} size={40}/><span><b>{named(position.symbol)}</b><small>{position.symbol}</small></span></Link></th>
                <td>{position.quantity}</td><td title={"Last recorded price " + usd(position.markCents)}>{amount(live?.priceCents ?? null)}</td><td>{amount(live?.valueCents ?? null)}</td><td data-tone={tone(live?.changePercent ?? null)}>{percent(live?.changePercent ?? null)}</td><td data-tone={tone(since)} title={paid ? "Average price paid " + usd(Math.round(paid)) : undefined}>{percent(since)}</td>
                <td><button type="button" className="control" onClick={() => { setQuoteSymbol(position.symbol); setSymbolInput(position.symbol); setSide("sell"); setQuantity(String(Math.min(1, position.quantity))); setQuotedProposal(null); setQuotedNotice(null); openOrder(); }}>Sell</button></td></tr>; })}</tbody></table></div>
              : <p className="d-note">Nothing yet. Make a practice trade below to start.</p>}
          </section>
          <section className="d-col" aria-labelledby="latest-trades"><h2 id="latest-trades" className="d-h2">Latest practice trades</h2>
            {trades.length ? trades.map(trade => { const sale = costs?.sales.find(item => item.at === trade.at && item.symbol === trade.order.symbol && trade.order.side === "sell"); return <div key={trade.index} className="d-name"><CompanyLogo symbol={trade.order.symbol} size={40}/><span><b>{trade.order.side === "buy" ? "Bought" : "Sold"} {trade.order.quantity} {named(trade.order.symbol)}{sale && (sale.gainCents < 0 ? ", lost " : ", made ") + usd(Math.abs(sale.gainCents))}</b><small>{day(trade.at)} at {usd(trade.order.priceCents)}</small></span></div>; }) : <p className="d-note">No trades yet.</p>}
            {finished > 0 && <div className="d-block" data-kind="coin" data-soft><h3 className={styles.right}>You were right {wins} {wins === 1 ? "time" : "times"} in {finished}</h3><p>{finished} finished {finished === 1 ? "trade" : "trades"} so far.{finished < 30 ? " At least 30 are needed before this says much." : ""}</p></div>}
          </section>
        </div>
        <section className={"d-block " + styles.ticket} data-kind="shop" aria-labelledby="quick-paper-order"><div><h2 id="quick-paper-order" className="d-h2">Make a practice trade</h2><p>Pick a company, choose how many shares, check it, then confirm. Prices are live New York prices from one exchange (IEX), with no fees. Nothing connects to a broker.</p></div>
          <div className={styles.ticketForm}>
            <form onSubmit={loadQuote} className="flex flex-wrap items-end gap-2">
              <label className={styles.field}>Ticker<input className="control" value={symbolInput} onChange={e=>{setSymbolInput(e.target.value);setQuotedProposal(null);setQuotedNotice(null);}} placeholder="e.g. NVDA" maxLength={10} required/></label>
              <button type="submit" className="control">Load quote</button>
            </form>
            {quoteSymbol&&<div className={styles.quote}><div><strong className="d-name"><CompanyLogo symbol={quoteSymbol} size={40}/>{quoteSymbol}</strong><p className="studio-meta">{quote?<> {quote.priceKind==="indicative-midpoint"?(quote.feed==="overnight"?"Overnight indicative midpoint":"Delayed SIP indicative midpoint"):quote.feed==="iex"?"Alpaca IEX trade":quote.feed==="delayed_sip"?"Delayed SIP trade":"Market data"} · {atText(quote.asOf)} · {quote.changePercent===null?"Change unavailable":"Change "+(quote.changePercent>0?"+":"")+quote.changePercent.toFixed(2)+"%"}{quote.status==="stale"?" · Stale":""}</>:"Verified market quote unavailable. Orders require a fresh regular-session IEX trade."}</p></div><strong>{quote?format(quote.price):"Unavailable"}</strong></div>}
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
          </div>
        </section>
        <div className={styles.columns}>
          <section className="d-block" aria-labelledby="risk-heading"><div className="d-between" style={{ marginBottom: 18 }}><h2 id="risk-heading" className="d-h2">Safety limits</h2><span className={styles.stateBadge} data-blocked={portfolio.killSwitch || portfolio.drawdownLatched}>{portfolio.killSwitch ? "All orders blocked" : portfolio.drawdownLatched ? "New buys blocked" : "Limits are on"}</span></div>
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
          <section className="d-col" aria-label="Spread and records">
            {portfolio.positions.length > 0 && <>
                <div className={styles.sectors}>
                  <h3>Sector exposure</h3>
                  {metrics.sectorExposure.map(sector => <div key={sector.sector} className={styles.sectorRow}>
                    <span>{sector.sector}</span><div className={styles.sectorTrack} aria-hidden="true"><span style={{ width: Math.min(100, sector.percent) + "%" }} /></div><strong>{sector.percent.toFixed(1)}%</strong>
                  </div>)}
                  <p className="muted text-xs">Based on manual sector classifications and marks; market weights are not supplied.</p>
                </div>
            </>}
            <p className="d-note">Fees so far: {usd(metrics.totalFeesCents)}. Recorded value after the last entry: {usd(metrics.equityCents)}. Your practice record lives only in this browser, and clearing its storage removes it.</p>
          </section>
        </div>
          <section className="panel" aria-labelledby="ledger-heading">
            <div className={styles.cardHead}><div><h2 id="ledger-heading" className={styles.title}>Everything recorded</h2><p className="d-note">{portfolio.events.length} entries, newest first</p></div></div>
            <div className={styles.eventList}>
              {portfolio.events.slice(-visibleEvents).reverse().map((event, index) => {
                const [label, detail] = eventLabel(event, usd);
                return <article className={styles.event} key={portfolio.events.length - index}>
                  <div className={styles.eventIcon} data-kind={event.kind} aria-hidden="true">{event.kind === "fill" ? "⇄" : event.kind === "kill" ? "!" : event.kind === "mark" ? "≋" : "+"}</div>
                  <div><h3>{label}</h3><p>{detail}</p><time dateTime={event.at}>{atText(event.at)}</time></div>
                  <div className={styles.eventBalance}><strong>{usd(event.equityAfterCents)}</strong><span>Equity · {usd(event.cashAfterCents)} cash</span></div>
                </article>;
              })}
              {visibleEvents < portfolio.events.length && <button className="control" type="button" onClick={() => setVisibleEvents(count => count + 20)}>Show earlier audit events</button>}
            </div>
          </section>

          <details className="studio-details"><summary>Type in a trade by hand</summary><div className={styles.workspace}>
            <section className="panel" aria-labelledby="proposal-heading">
              <div className={styles.cardHead}><div><h2 id="proposal-heading" className={styles.title}>Propose an order</h2></div><SourceBadge status="demo" source="User-supplied hypothetical input" /></div>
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

        {portfolio.positions.length > 0 && <details className="studio-details"><summary>Correct a saved price by hand</summary>
                <form className={styles.markForm} onSubmit={submitMark}>
                  <label className={styles.field}>Held symbol<select className="control" required value={markSymbol} onChange={e => setMarkSymbol(e.target.value)}><option value="">Select holding</option>{portfolio.positions.map(position => <option key={position.symbol}>{position.symbol}</option>)}</select></label>
                  <label className={styles.field}>New hypothetical mark (USD)<input className="control" value={markPrice} onChange={e => setMarkPrice(e.target.value)} inputMode="decimal" maxLength={12} placeholder="0.00" required /></label>
                  <button className="control" type="submit">Update hypothetical mark</button>
                </form>
        </details>}
      </>}
    </div>;
}
