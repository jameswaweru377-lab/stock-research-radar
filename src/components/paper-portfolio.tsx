"use client";
import Link from "next/link";
import {usePaperLedger,changeEvent} from "./use-paper-ledger";
import {useBenchmarkReturn} from "./use-paper-benchmark";
import {PaperAllocation,PaperHoldings,PaperRecentTrades,day} from "./paper-portfolio-views";
import {useSessionQuoteReading} from "./use-session-quotes";
import {usePaperMarket,usePaperQuoteSymbols} from "./use-paper-session";
import {normalizeSymbol} from "../lib/data/symbol";
import {prepareQuotedPaperOrder,confirmQuotedPaperOrder,maximumQuotedPurchase} from "../lib/market/quoted-paper-order";
import { useCurrency } from "./currency";

import { useMemo, useState, type FormEvent } from "react";
import { CompanyLogo } from "./company-logo";
import { AreaLine } from "./area-line";
import { useCompanyNames } from "./use-company-names";
import { paperCosts } from "../lib/paper-costs";
import { shortCompanyName } from "../lib/market/company-name";
import {
  approveOrder, createPortfolio, parseCents, parseShares, portfolioMetrics, shareValueCents,
  proposeOrder, readPortfolio, setKillSwitch, updateMark, writePortfolio,
  type OrderInput, type Outcome, type Portfolio, type PortfolioEvent, type Proposal,
} from "@/lib/paper-portfolio";
import styles from "./paper-portfolio.module.css";

const utc = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const now = () => new Date().toISOString();
const atText = (at: string) => utc.format(new Date(at)) + " UTC";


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
  const read=usePaperLedger();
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
        <PaperAllocation portfolio={portfolio} shares={shares} cashPercent={cashPercent} companies={companies} named={named} usd={usd} openOrder={openOrder}/>
        <div className={styles.columns}>
          <PaperHoldings portfolio={portfolio} market={market} costs={costs} named={named} usd={usd} amount={amount} percent={percent} tone={tone} onSell={position => { setQuoteSymbol(position.symbol); setSymbolInput(position.symbol); setSide("sell"); setQuantity(String(Math.min(1, position.quantity))); setQuotedProposal(null); setQuotedNotice(null); openOrder(); }}/>
          <PaperRecentTrades trades={trades} costs={costs} wins={wins} finished={finished} named={named} usd={usd}/>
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
      </>}
    </div>;
}
