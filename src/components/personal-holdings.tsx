"use client";
import Link from "next/link";
import {PageCover} from "./page-cover";
import {PortfolioCurrencyProvider,usePortfolioCurrency} from "./portfolio-currency";
import {PortfolioHeatmap} from "./portfolio-heatmap";
import {formatHoldingMoney,formatHoldingShares} from "@/lib/portfolio-visuals";
import {useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent} from "react";
import {applyAppChanges, applyShareCorrections, applyTickerCorrections, date, estimateStartingCents, maxImportLength, parseRows, putSnapshot, readHistory, toDraft, withTotals, type Holding, type Snapshot} from "@/lib/personal-holdings";
import {holdingRemovalKey,markHoldingRemoved,removedHoldingKeys} from "@/lib/personal-holdings-removals";
import styles from "./personal-holdings.module.css";
import {portfolioMarketDay,type PortfolioMarketDay} from "@/lib/portfolio-delayed";
import {holdingMarketMove} from "./portfolio-market-move";
import {usePortfolioDelayedReading,type PortfolioDelayedReading} from "./portfolio-delayed-prices";
import {estimateMarketGain,sharesFromValue,summarizeHoldingMarket} from "@/lib/portfolio-holdings-market";
import {holdingRowMarketQuote} from "@/lib/portfolio-row-quotes";
import {HoldingsAccountPanel} from "./holdings-account-panel";
import {PortfolioSnowflake} from "./portfolio-snowflake";
import {PortfolioVisitChart} from "./portfolio-visit-chart";

export const updateEvent = "radar-holdings-saved";

const quoteTime = new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const appPercent = new Intl.NumberFormat("en-US", {style:"percent", maximumFractionDigits:2, signDisplay:"exceptZero"});
const loading = Symbol("loading");
const unavailable = Symbol("unavailable");
function subscribe(fn: () => void) {
  window.addEventListener("storage",fn);
  window.addEventListener(updateEvent,fn);
  return () => {
    window.removeEventListener("storage",fn);
    window.removeEventListener(updateEvent,fn);
  };
}

function MarketEstimate({market,gain,scope,variant,accountName}: {
  market:ReturnType<typeof summarizeHoldingMarket>;gain:ReturnType<typeof estimateMarketGain>;
  scope:string;variant?:"headline"|"account-mix";accountName?:string;
}) {
  const {money}=usePortfolioCurrency();
  function value(rate:number|null,cents:number|null) {
    if(rate===null||cents===null)return <span className="muted">Unavailable</span>;
    const tone=rate===0 ? undefined : rate>0 ? "up" : "down";
    return <span className={styles.change} data-tone={tone}><strong>{appPercent.format(rate)}</strong> <span>{money(cents,true)}</span></span>;
  }
  return <div className={styles.marketEstimate} data-variant={variant} role="group" aria-label={scope+" summary"}>
    <div className={styles.marketHeading}>{accountName&&<strong>{accountName}</strong>}<b className={styles.marketTotal}>{market.marketCents===null ? "Unavailable" : money(market.marketCents)}</b>{market.closeSession&&<span className="muted">Market closed · at the <time dateTime={market.closeSession}>{market.closeSession}</time> close</span>}</div>
    <dl className={styles.marketChanges}>
      <div><dt>Since purchase</dt><dd>{value(gain?.rate??null,gain?.cents??null)}</dd></div>
      <div><dt>Today</dt><dd>{value(market.dailyRate,market.dailyCents)}</dd></div>
    </dl>
  </div>;
}

const readingQuote=(reading:PortfolioDelayedReading)=>(row:Holding)=>
  holdingRowMarketQuote(row,reading.marks,reading.now,reading.rowQuotes,reading.completed);

function estimateFor(rows:readonly Holding[],reading:PortfolioDelayedReading) {
  const quote=readingQuote(reading);
  return {
    market:summarizeHoldingMarket(rows,reading.marks,reading.now,reading.completed,quote),
    gain:estimateMarketGain(rows,reading.marks,reading.now,reading.completed,quote),
  };
}

type RequestRemoval = (row: Holding, opener: HTMLButtonElement | null) => void;

function HoldingActions({row,onRemove}: {row:Holding; onRemove:RequestRemoval}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const anchor = {"--holding-menu-anchor":"--holding-"+id.replace(/[^\w-]/g,"-")} as CSSProperties;
  return <>
    <button ref={trigger} type="button" className={styles.rowAction} style={anchor} popoverTarget={id}
      aria-label={"Actions for "+row.label+" in "+row.account}>
      <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
        <circle cx="8" cy="3" r="1.4"/><circle cx="8" cy="8" r="1.4"/><circle cx="8" cy="13" r="1.4"/>
      </svg>
    </button>
    <div ref={panel} id={id} className={styles.rowMenu} style={anchor} popover="auto" role="group"
      aria-label={"Holding actions for "+row.label+" in "+row.account}>
      <button type="button" onClick={()=>{panel.current?.hidePopover();onRemove(row,trigger.current);}}>Remove holding</button>
    </div>
  </>;
}

function GroupedHoldings({rows,scroll=false,marketDay,reading,onRemove}: {rows: readonly Holding[]; scroll?:boolean; marketDay?:PortfolioMarketDay|null; reading?:PortfolioDelayedReading; onRemove?:RequestRemoval}) {
  const {money} = usePortfolioCurrency();
  const groups = new Map<string, Holding[]>();
  for (const row of rows) {
    const group = row.account.toLowerCase();
    groups.set(group,[...groups.get(group) ?? [],row]);
  }
  return <div className={styles.groups}>{[...groups.values()].map(group => {
    const totals = withTotals(group);
    return <section key={group[0].account}>
      <h3>{group[0].account}</h3>
      {!reading && <p className="d-note">{totals.total === null ? money(totals.known) + " known · " + totals.missing + " missing" : money(totals.total)}</p>}
      {reading && <MarketEstimate {...estimateFor(group,reading)} scope={group[0].account}/>}
      <div className={scroll ? styles.tableScroll : undefined} role={scroll ? "region" : undefined} aria-label={scroll ? group[0].account + " holdings" : undefined} tabIndex={scroll ? 0 : undefined}>
      <table className={styles.table}>
        <thead><tr><th scope="col">Holding</th>{marketDay!==undefined&&<th scope="col">Daily change</th>}<th scope="col">Shares</th><th scope="col">Overall change</th>{!reading&&<th scope="col" aria-label="Estimated bought value"><abbr title="Estimated bought value">B. value</abbr></th>}<th scope="col" aria-label={reading?"Current delayed market value":"Current recorded value"}><abbr title={reading?"Current delayed market value":"Current recorded value"}>C. value</abbr></th>{onRemove&&<th scope="col" className={styles.actionsCell} aria-label="Holding actions"/>}</tr></thead>
        <tbody>{group.map(row => {const start = estimateStartingCents(row);
          const quoted=reading?readingQuote(reading)(row):null;
          const heldPriceNote=quoted&&"heldClose" in quoted ? "No trade yet today; held at the "+quoted.heldClose+" close"
            : quoted?.retained ? "Last verified delayed quote at "+quoteTime.format(new Date(quoted.mark.asOf))+" EAT" : undefined;
          const current=reading?(quoted?.valueCents??null):row.valueCents;
          const overall=reading?(quoted&&start!==null&&start>0?(quoted.valueCents-start)/start:undefined):
            row.appChangeBps===undefined?undefined:row.appChangeBps/10_000;
          const marketMove=holdingMarketMove(marketDay,row.label);
          const daily=marketMove?.bps;
          const dailyText=daily===undefined?null:appPercent.format(daily/10_000);
          return <tr key={row.label}>
          <th scope="row"><span className={styles.holdingName}><span className={styles.holdingMark} aria-hidden="true">{Array.from(row.label).slice(0,2).join("").toUpperCase()}</span><span title={row.label}>{row.label}</span></span></th>
          {marketDay!==undefined&&<td className={styles.change} data-tone={daily===undefined||daily===0?undefined:daily>0?"up":"down"}>
            {dailyText===null?<span aria-label="Daily change unavailable">—</span>:<span title={marketMove?.provenance?.text} aria-label={dailyText+" daily change"+(marketMove?.provenance ? " · "+marketMove.provenance.text : "")}>{dailyText}</span>}
          </td>}
          <td title={row.shares??undefined}>{formatHoldingShares(row.shares)}</td>
          <td className={styles.change} data-tone={overall === undefined || overall === 0 ? undefined : overall > 0 ? "up" : "down"}>
            {overall === undefined ? <span aria-label="Overall change unavailable">-</span> : <span title={heldPriceNote} aria-label={heldPriceNote ? appPercent.format(overall)+" overall change · "+heldPriceNote : undefined}>{appPercent.format(overall)}</span>}
          </td>
          {!reading&&<td>{start === null ? <span aria-label="Cannot estimate">—</span> : money(start)}</td>}<td>{current === null ? <span aria-label="Current value unavailable">-</span> : <span title={heldPriceNote} aria-label={heldPriceNote ? money(current)+" current value · "+heldPriceNote : undefined}>{money(current)}</span>}</td>
           {onRemove&&<td className={styles.actionsCell}><HoldingActions row={row} onRemove={onRemove}/></td>}
        </tr>;})}</tbody>
      </table>
      </div>
    </section>;
  })}</div>;
}

function History({history}: {history: readonly Snapshot[]}) {
  const {money} = usePortfolioCurrency();
  const points = history.map(({day,rows}) => ({day,value:withTotals(rows).total}));
  const values = points.flatMap(p => p.value === null ? [] : [p.value]);
  if (values.length < 2) return <div className={styles.chartEmpty}>
    <svg viewBox="0 0 90 48" width="90" height="48" aria-hidden="true"><path d="M3 43h84M3 24h84M3 5h84" fill="none" stroke="currentColor" strokeDasharray="4 5"/><circle cx="45" cy="24" r="4" fill="currentColor"/></svg>
    <strong>{history.length ? "Your timeline starts here" : "A timeline for what you hold"}</strong>
    <p className="d-note">The line appears once you save two dates with a value for every holding.</p>
  </div>;
  const min = Math.min(...values), max = Math.max(...values);
  const mid = (max + min) / 2;
  const flat = max === min;
  const plottedPoints = points.filter(p => p.value !== null);
  const elapsed = Date.parse(points.at(-1)!.day) - Date.parse(points[0].day);
  const xs = points.map(p => 10 + 980 * (Date.parse(p.day) - Date.parse(points[0].day)) / elapsed);
  const ys = points.map(p => p.value === null ? null : flat ? 90 : 160 - 140 * (p.value - min) / (max - min));
  const segments: string[][] = [];
  let current: string[] = [];
  ys.forEach((y,i) => {
    if (y === null) { current = []; return; }
    if (!current.length) segments.push(current);
    current.push(xs[i] + "," + y);
  });
  return <figure className={styles.figure}>
    <div className={styles.plot}>
      <div className={styles.axis} aria-hidden="true">{!flat && <span>{money(max)}</span>}<span>{money(mid)}</span>{!flat && <span>{money(min)}</span>}</div>
      <svg viewBox="0 0 1000 180" preserveAspectRatio="none" role="img" aria-label={"Recorded holdings value from " + money(plottedPoints[0].value!) + " to " + money(plottedPoints.at(-1)!.value!)}>
        <defs><linearGradient id="holdings-chart-fill" x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox"><stop offset="0" stopColor="currentColor" stopOpacity=".3"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
        {(flat ? [90] : [20,90,160]).map(y => <line key={y} x1="0" x2="1000" y1={y} y2={y} stroke="var(--line)" strokeWidth="1" strokeDasharray="4 5" vectorEffect="non-scaling-stroke"/>)}
        {segments.map((segment,i) => segment.length > 1 && <g key={i}>
          <polygon points={segment[0].split(",")[0] + ",171 " + segment.join(" ") + " " + segment.at(-1)!.split(",")[0] + ",171"} fill="url(#holdings-chart-fill)"/>
          <polyline points={segment.join(" ")} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
        </g>)}
        {ys.map((y,i) => y === null ? null : <line key={points[i].day} x1={xs[i]} x2={xs[i]} y1={y} y2={y+.25} stroke="currentColor" strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke"><title>{points[i].day + ": " + money(points[i].value!)}</title></line>)}
      </svg>
    </div>
    <figcaption className={styles.dates}><time>{points[0].day}</time><time>{points.at(-1)!.day}</time></figcaption>
    <details><summary>Recorded values by date</summary><ol>{points.map(p => <li key={p.day}>{p.day}: {p.value === null ? "Incomplete" : money(p.value)}</li>)}</ol></details>
  </figure>;
}

function AccountMix({rows,reading}: {rows: readonly Holding[]; reading:PortfolioDelayedReading}) {
  const accounts = new Map<string,Holding[]>();
  for (const row of rows) {
    const key=row.account.toLowerCase();
    const account=accounts.get(key)??[];
    account.push(row);
    accounts.set(key,account);
  }
  const ranked=[...accounts.values()].map(parts=>({name:parts[0].account,...estimateFor(parts,reading)}))
    .sort((a,b)=>(b.market.marketCents??-1)-(a.market.marketCents??-1)||a.name.localeCompare(b.name));
  return <section className={"d-block " + styles.card}>
    <div className={styles.sectionHead}><h2 className="d-h2">Where it sits</h2></div>
    {!ranked.length ? <p className="d-note">Add holdings to see your accounts.</p> :
      <ul className={styles.mixList}>{ranked.map((a,i) => <li key={a.name}>
        <span className={styles.mixDot} data-color={i%3} aria-hidden="true"/>
        <MarketEstimate market={a.market} gain={a.gain} scope={"Account mix: "+a.name} variant="account-mix" accountName={a.name}/>
      </li>)}</ul>}
  </section>;
}

export function PersonalHoldings({scope}: {scope:string}) {
  return <PortfolioCurrencyProvider scope={scope}><PersonalHoldingsView scope={scope}/></PortfolioCurrencyProvider>;
}

function PersonalHoldingsView({scope}: {scope:string}) {
  const {currency,rate,select} = usePortfolioCurrency();
  const storageKey = "radar:personal-holdings:v1:" + scope;
  const removalKey = storageKey + ":removed";
  const [removal,setRemoval] = useState({day:"",key:""});
  const [removalNotice,setRemovalNotice] = useState("");
  const [pendingRemoval,setPendingRemoval] = useState<{raw:string;day:string;key:string;account:string;label:string}|null>(null);
  const removalDialog = useRef<HTMLDialogElement>(null);
  const cancelRemoval = useRef<HTMLButtonElement>(null);
  const removalOpener = useRef<HTMLButtonElement|null>(null);
  const removalFallback = useRef<HTMLElement>(null);
  const confirmationId = useId();
  const [day,setDay] = useState("");
  const [draft,setDraft] = useState("");
  const [preview,setPreview] = useState<Snapshot | null>(null);
  const [notice,setNotice] = useState("");
  const [changeDraft,setChangeDraft] = useState("");
  const [changeNotice,setChangeNotice] = useState("");
  const [shareDraft,setShareDraft] = useState("");
  const [shareNotice,setShareNotice] = useState("");
  const [tickerDraft,setTickerDraft] = useState("");
  const [tickerNotice,setTickerNotice] = useState("");
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A browser back/forward snapshot must not re-show an old owner view after sign-out.
    const hide = () => { if (shell.current) shell.current.hidden = true; };
    const recheck = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener("pagehide",hide);
    window.addEventListener("pageshow",recheck);
    return () => {
      window.removeEventListener("pagehide",hide);
      window.removeEventListener("pageshow",recheck);
    };
  }, []);
  const raw = useSyncExternalStore<string | typeof loading | typeof unavailable | null>(subscribe, () => {
    try { return window.localStorage.getItem(storageKey); }
    catch { return unavailable; }
  }, () => loading);
  const removalRaw = useSyncExternalStore<string | typeof unavailable | null>(subscribe, () => {
    try { return window.localStorage.getItem(removalKey); }
    catch { return unavailable; }
  }, () => null);
  let history: Snapshot[] | null = null;
  if (typeof raw !== "symbol") {
    try { history = readHistory(raw); }
    catch { /* Do not overwrite invalid saved data. */ }
  }
  const latest = history?.at(-1);
  let activeRows: Holding[] = [];
  let removalError = false;
  try {
    const removed = removedHoldingKeys(latest,removalRaw);
    activeRows = latest?.rows.filter(row=>!removed.has(holdingRemovalKey(row))) ?? [];
  } catch { removalError = true; }
  const active = latest && activeRows.length ? {...latest,rows:activeRows} : null;
  const delayed = usePortfolioDelayedReading(activeRows);
  // Priced while the review is open, so rounded share counts can be worked out from each value on save.
  const previewReading = usePortfolioDelayedReading(preview?.rows ?? []);
  const previewShares = preview?.rows.map(row=>sharesFromValue(row,readingQuote(previewReading.result)(row)?.mark.price)) ?? [];
  const combined=active ? estimateFor(active.rows,delayed.result) : null;
  const marketDay=portfolioMarketDay(delayed.result,{includeRetained:true});
  const marketRows=active?.rows.map(row=>{
    const value=readingQuote(delayed.result)(row)?.valueCents;
    return {...row,valueCents:value===undefined?null:Math.round(value)};
  });

  function requestRemoval(row: Holding, opener: HTMLButtonElement | null) {
    if (!latest || typeof raw !== "string" || !removalDialog.current || removalDialog.current.open) return;
    removalOpener.current = opener;
    setRemovalNotice("");
    setPendingRemoval({raw,day:latest.day,key:holdingRemovalKey(row),account:row.account,label:row.label});
    removalDialog.current.showModal();
    cancelRemoval.current?.focus();
  }

  function reviewRemoval(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!latest || removal.day !== latest.day) return;
    const row = activeRows.find(item=>holdingRemovalKey(item)===removal.key);
    const opener = (e.nativeEvent as SubmitEvent).submitter;
    if (row) requestRemoval(row,opener instanceof HTMLButtonElement ? opener : null);
  }

  function removeHolding(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!pendingRemoval) return;
    try {
      const currentRaw = window.localStorage.getItem(storageKey);
      if (currentRaw !== pendingRemoval.raw) throw new Error("Saved holdings changed. Select the holding again.");
      const current = readHistory(currentRaw).at(-1);
      const next = markHoldingRemoved(current,pendingRemoval.day,pendingRemoval.key,window.localStorage.getItem(removalKey));
      window.localStorage.setItem(removalKey,next);
      window.dispatchEvent(new Event(updateEvent));
      setRemovalNotice("Removed from current holdings. Saved history is unchanged.");
    } catch (error) {
      setRemovalNotice(error instanceof Error && !(error instanceof DOMException) ? error.message : "Not saved. Check browser storage permissions.");
    }
    setRemoval({day:"",key:""});
    removalDialog.current?.close();
  }

  function finishRemovalDialog() {
    setPendingRemoval(null);
    const opener = removalOpener.current;
    removalOpener.current = null;
    requestAnimationFrame(()=>{
      if (opener?.isConnected && !opener.disabled) opener.focus();
      else removalFallback.current?.focus();
    });
  }

  function review(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setNotice("");
    try {
      if (!history || !date(day)) throw new Error("Enter a valid snapshot date.");
      if (history.some(s => s.day === day)) throw new Error("A snapshot is already saved for that date.");
      setPreview({day,rows:parseRows(draft)});
    } catch (error) {
      setPreview(null);
      setNotice(error instanceof Error ? error.message : "Could not review this snapshot.");
    }
  }

  function saveReportedChanges(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!latest) return;
    try {
      const current = readHistory(window.localStorage.getItem(storageKey));
      if (current.at(-1)?.day !== latest.day) throw new Error("A newer snapshot was saved. Review the date first.");
      const next = applyAppChanges(current,latest.day,changeDraft);
      window.localStorage.setItem(storageKey,JSON.stringify(next));
      window.dispatchEvent(new Event(updateEvent));
      setChangeDraft("");
      setChangeNotice("App-reported changes saved on this browser.");
    } catch (error) {
      setChangeNotice(error instanceof Error && !(error instanceof DOMException) ? error.message : "Not saved. Check browser storage permissions.");
    }
  }

  function saveShares(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!latest) return;
    try {
      const current=readHistory(window.localStorage.getItem(storageKey));
      if (current.at(-1)?.day!==latest.day) throw new Error("A newer snapshot was saved. Check the date first.");
      const next=applyShareCorrections(current,latest.day,shareDraft);
      window.localStorage.setItem(storageKey,JSON.stringify(next));
      window.dispatchEvent(new Event(updateEvent));
      setShareDraft("");
      setShareNotice("Share counts corrected on this browser.");
    } catch (error) {
      setShareNotice(error instanceof Error && !(error instanceof DOMException) ? error.message : "Share counts were not saved.");
    }
  }

  function saveTickerLabels(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!latest) return;
    try {
      const current = readHistory(window.localStorage.getItem(storageKey));
      const next = applyTickerCorrections(current,latest.day,tickerDraft);
      const removed = removedHoldingKeys(current.at(-1),window.localStorage.getItem(removalKey));
      const remaining = new Set(next.at(-1)?.rows.map(holdingRemovalKey));
      if ([...removed].some(key=>!remaining.has(key))) throw new Error("A removed holding cannot be renamed. Add it in a new snapshot if you hold it again.");
      window.localStorage.setItem(storageKey,JSON.stringify(next));
      window.dispatchEvent(new Event(updateEvent));
      setTickerDraft("");
      setTickerNotice("Ticker labels corrected on this browser.");
    } catch (error) {
      setTickerNotice(error instanceof Error && !(error instanceof DOMException) ? error.message : "Ticker labels were not saved.");
    }
  }

  function save() {
    if (!preview) return;
    try {
      const current = readHistory(window.localStorage.getItem(storageKey));
      const next = putSnapshot(current,{...preview,rows:preview.rows.map((row,i)=>previewShares[i] ? {...row,shares:previewShares[i]} : row)});
      window.localStorage.setItem(storageKey,JSON.stringify(next));
      window.dispatchEvent(new Event(updateEvent));
      setDraft("");
      setDay("");
      setPreview(null);
      setNotice("Snapshot saved on this browser.");
    } catch {
      setNotice("Not saved. Check for a snapshot on the same date or unavailable browser storage.");
    }
  }

  return <div ref={shell} className={"d-stack " + styles.shell}>
    <nav className={styles.tabs} aria-label="Portfolio views">
      <span className={styles.current} aria-current="page">My Holdings</span>
      <Link className={styles.tab} href="/portfolio" prefetch={false}>Practice portfolio ↗</Link>
    </nav>
    <PageCover kind="shop" shape="arch" title="My Holdings" lede="Your positions across accounts, together in one private view.">
      <span className={styles.privateBadge}>Private · Manual tracking</span>
      <div className={styles.currencySwitch} role="group" aria-label="My Holdings display currency">
        {(["KES","USD"] as const).map(unit=><button key={unit} type="button" aria-pressed={currency===unit} onClick={()=>select(unit)}>{unit}</button>)}
      </div>
      {history && <a className="d-btn" href="#holdings-entry">{latest ? "Add snapshot" : "Add your first snapshot"}</a>}
    </PageCover>
    {raw === loading && <p role="status">Loading saved snapshots…</p>}
    {raw !== loading && !history && <p role="alert">Holdings storage is unavailable or unreadable. No data was changed.</p>}
    {history && <>
      {removalError && <p role="alert">Current holdings could not be verified. Your saved snapshots are unchanged.</p>}
      <div className={styles.bento}>
        <section ref={removalFallback} tabIndex={-1} className={"d-block " + styles.card + " " + styles.chartCard} aria-label="Portfolio market value">
          {active && combined ? <>
            <h2 className="d-h2">Grand total</h2>
            <MarketEstimate {...combined} scope="Combined holdings" variant="headline"/>
            <PortfolioVisitChart rows={active.rows} reading={delayed.result}/>
            <details className={styles.quoteInfo}><summary>About these values</summary>
              <p>Regular-session Alpaca SIP quotes are delayed by at least 15 minutes. Totals exclude cash. Each holding keeps its last verified price until a newer trade arrives, so a quiet stock or a missed refresh does not drop it from the total. A holding that has not traded yet today is held at the previous close and adds no move to Today.</p>
              <p>{combined.market.priced} of {combined.market.positions} positions priced. {combined.market.compared} of {combined.market.positions} positions compared to their previous close. {combined.market.asOf&&<>Oldest quote: <time dateTime={combined.market.asOf}>{combined.market.asOf.slice(11,16)} UTC</time>.</>} {combined.market.closeSession&&<>Outside the delayed session, values use the <time dateTime={combined.market.closeSession}>{combined.market.closeSession}</time> closing prices.</>}</p>
              <p>Since purchase estimates buy values from the saved value and app-reported gain, not broker cost basis. The chart uses only holdings priced at every point in the recent line, so it may cover fewer holdings than the grand total. It starts over after a quote outage, a change to saved positions or the end of the session.</p>
              {currency==="KES" && <p>{rate ? <>FX: {rate.rate} KES per USD on <time dateTime={rate.updatedAt}>{rate.updatedAt.slice(0,10)}</time>.</> : "KES conversion is unavailable; amounts are shown in USD."}</p>}
            </details>
          </> : <h2 className="d-h2">{removalError ? "Current holdings unavailable" : latest ? "No current holdings" : "No holdings yet"}</h2>}
        </section>
        <AccountMix rows={activeRows} reading={delayed.result}/>
      </div>
      {active && marketRows && <PortfolioSnowflake snapshot={{...active,rows:marketRows}} marketWeighted/>}
      {active && <PortfolioHeatmap snapshot={active} delayed={delayed.result}/>}
      <p className={styles.removalStatus} role="status">{removalNotice}</p>
      {active && <section className={"d-block " + styles.card}>
        <div className={styles.sectionHead}><h2 className="d-h2">What you hold</h2></div>
        <GroupedHoldings rows={active.rows} marketDay={marketDay} reading={delayed.result} scroll onRemove={requestRemoval}/>
      </section>}
      <dialog ref={removalDialog} className={styles.removalDialog} aria-labelledby={confirmationId}
        aria-describedby={confirmationId+"-note"} onClose={finishRemovalDialog}>
        <form onSubmit={removeHolding}>
          <h2 id={confirmationId}>Are you sure you want to remove this holding?</h2>
          <p id={confirmationId+"-note"}>{pendingRemoval&&<strong>{pendingRemoval.label} in {pendingRemoval.account}. </strong>}This removes it from current holdings on this browser. Saved snapshots stay unchanged. It does not record a sale or add cash.</p>
          <div className={styles.removalButtons}>
            <button ref={cancelRemoval} type="button" className="d-btn" onClick={()=>removalDialog.current?.close()}>No</button>
            <button type="submit" className="d-btn" disabled={!pendingRemoval}>Yes, remove</button>
          </div>
        </form>
      </dialog>
      {!removalError && typeof raw !== "symbol" && typeof removalRaw !== "symbol" && <HoldingsAccountPanel storageKey={storageKey} removalKey={removalKey} raw={raw} removalRaw={removalRaw}/>}
      <section id="holdings-entry" className={"d-block " + styles.card + " " + styles.entry}>
        <div className={styles.sectionHead}><span className={styles.eyebrow}>Manual entry</span><h2 className="d-h2">{latest ? "Add a dated snapshot" : "Add your first snapshot"}</h2></div>
        <p>Enter your holdings as of one date. For a new purchase, copy the previous holdings, then enter updated shares and values before saving.</p>
        <p className="d-note">Saved to this browser first. Clearing site data removes them unless they are also saved to your account above. No broker connection.</p>
        <form className={styles.form} onSubmit={review}>
          <label>Snapshot date <input className="control" type="date" required value={day} onChange={e=>{setDay(e.target.value);setPreview(null);}}/></label>
          <label>Holdings <textarea className="control" rows={7} maxLength={maxImportLength} required value={draft} aria-describedby="holdings-format" onChange={e=>{setDraft(e.target.value);setPreview(null);}}/></label>
          <p id="holdings-format" className="d-note">One row per holding: account, holding label, shares, USD value, and an optional app change %. Commas or tabs work. Leave an unknown field blank.</p>
          <div className={styles.tabs}>
            {active && <button className="d-btn" type="button" disabled={!!draft} onClick={()=>{setDraft(toDraft(activeRows));setPreview(null);}}>Copy last holdings (not values)</button>}
            <button className="d-btn" type="submit">Review snapshot</button>
          </div>
        </form>
        {notice && <p role="status">{notice}</p>}
        {!!history.length && <details><summary>Saved snapshot history</summary><History history={history}/></details>}
        {preview && <div className={styles.preview}>
          <h3>Review · {preview.day}</h3>
          <p className="d-note">Known listed value: {formatHoldingMoney(withTotals(preview.rows).known,"USD",null)} · {withTotals(preview.rows).missing} missing values</p>
          <GroupedHoldings rows={preview.rows}/>
          <p className="d-note">{previewShares.filter(Boolean).length} rounded share counts will be worked out from value ÷ the latest price when you save. Others are kept as entered.</p>
          <button className="d-btn" type="button" onClick={save}>Save to this browser</button>
        </div>}
      </section>
      {latest && <section className={"d-block " + styles.card + " " + styles.entry} aria-labelledby="manage-saved-holdings">
        <div className={styles.sectionHead}>
          <span className={styles.eyebrow}>Portfolio tools</span>
          <h2 id="manage-saved-holdings" className="d-h2">Manage saved holdings</h2>
          <p className="d-note">Correct ticker labels, share counts, or the broker-reported change used to estimate buy value.</p>
        </div>
        <details className={styles.changesEditor}>
          <summary>Remove a holding</summary>
          <form className={styles.form} onSubmit={reviewRemoval}>
            <label>Holding to remove <select className="control" required disabled={!activeRows.length}
              value={removal.day===latest.day ? removal.key : ""} aria-describedby="holding-removal-info"
              onChange={e=>{setRemoval({day:latest.day,key:e.target.value});setRemovalNotice("");}}>
              <option value="">{removalError ? "Unavailable" : activeRows.length ? "Select a holding" : "No current holdings"}</option>
              {activeRows.map(row=><option key={holdingRemovalKey(row)} value={holdingRemovalKey(row)}>{row.account} / {row.label}</option>)}
            </select></label>
            <p id="holding-removal-info" className="d-note">Remove it from the current holdings on this browser only. Saved snapshots stay unchanged. This does not record a sale or add cash.</p>
            <button className="d-btn" type="submit" disabled={removal.day!==latest.day||!activeRows.some(row=>holdingRemovalKey(row)===removal.key)}>Remove from current holdings</button>
          </form>
        </details>
        <details className={styles.changesEditor}>
          <summary>Correct saved ticker labels</summary>
          <form className={styles.form} onSubmit={saveTickerLabels}>
            <label>Ticker corrections <textarea className="control" rows={4} maxLength={maxImportLength} required value={tickerDraft}
              aria-describedby="ticker-correction-format" onChange={e=>{setTickerDraft(e.target.value);setTickerNotice("");}}/></label>
            <p id="ticker-correction-format" className="d-note">One row per correction: account, exact saved holding label, exact uppercase ticker from your broker. Updates only the {latest.day} snapshot in this browser. Shares, recorded values, gains and older snapshots stay unchanged.</p>
            <button className="d-btn" type="submit">Save ticker corrections</button>
            {tickerNotice && <p role="status">{tickerNotice}</p>}
          </form>
        </details>
        <details className={styles.changesEditor}>
          <summary>Correct saved share counts</summary>
          <form className={styles.form} onSubmit={saveShares}>
            <label>Share corrections <textarea className="control" rows={4} maxLength={maxImportLength} required value={shareDraft}
              aria-describedby="share-correction-format" onChange={e=>{setShareDraft(e.target.value);setShareNotice("");}}/></label>
            <p id="share-correction-format" className="d-note">One row per correction: account, exact saved holding label, shares. This only changes share counts in the {latest.day} snapshot.</p>
            <button className="d-btn" type="submit">Save share corrections</button>
            {shareNotice && <p role="status">{shareNotice}</p>}
          </form>
        </details>
        <details className={styles.changesEditor}>
          <summary>Add app-reported changes</summary>
          <form className={styles.form} onSubmit={saveReportedChanges}>
            <label>Reported changes <textarea className="control" rows={5} maxLength={maxImportLength} required
              value={changeDraft} aria-describedby="reported-change-format" onChange={e=>{setChangeDraft(e.target.value);setChangeNotice("");}}/></label>
            <p id="reported-change-format" className="d-note">One row per change: account, exact holding label, signed percentage. Updates {latest.day} only without changing shares or values.</p>
            <button className="d-btn" type="submit">Save app-reported changes</button>
            {changeNotice && <p role="status">{changeNotice}</p>}
          </form>
        </details>
      </section>}
    </>}
  </div>;
}
