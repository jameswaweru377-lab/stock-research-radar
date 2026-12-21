"use client";
import Link from "next/link";
import {PageCover} from "./page-cover";
import {PortfolioCurrencyProvider,usePortfolioCurrency} from "./portfolio-currency";
import {PortfolioHeatmap} from "./portfolio-heatmap";
import {formatHoldingMoney,formatHoldingShares} from "@/lib/portfolio-visuals";
import {useEffect, useRef, useState, useSyncExternalStore, type FormEvent} from "react";
import {applyAppChanges, applyShareCorrections, applyTickerCorrections, date, estimateStartingCents, maxImportLength, parseRows, putSnapshot, readHistory, toDraft, withTotals, type Holding, type Snapshot} from "@/lib/personal-holdings";
import styles from "./personal-holdings.module.css";
import {portfolioMarketDay,type PortfolioMarketDay} from "@/lib/portfolio-delayed";
import {holdingMarketMove,MarketMoveAttribution} from "./portfolio-market-move";
import {usePortfolioDelayedReading,type PortfolioDelayedReading} from "./portfolio-delayed-prices";
import {estimateMarketGain,holdingMarketQuote,summarizeHoldingMarket} from "@/lib/portfolio-holdings-market";
import {PortfolioSnowflake} from "./portfolio-snowflake";

const updateEvent = "radar-holdings-saved";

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

function MarketEstimate({rows,reading,scope,variant}: {rows:readonly Holding[]; reading:PortfolioDelayedReading; scope:string; variant?:"headline"|"account-mix"}) {
  const {money}=usePortfolioCurrency();
  const m=summarizeHoldingMarket(rows,reading.marks,reading.now);
  const gain=estimateMarketGain(rows,reading.marks,reading.now);
  const tone=m.dailyRate===null || m.dailyRate===0 ? undefined : m.dailyRate>0 ? "up" : "down";
  return <div className={styles.marketEstimate} data-variant={variant} role="group" aria-label={scope+" delayed market estimate"}>
    <span className={styles.eyebrow}>Delayed market estimate</span>
    {m.marketCents===null ? <p className="d-note">No current quote for these saved positions.</p> : <>
      <div className={styles.estimate}>
        <b>{money(m.marketCents)}</b><span className="d-note">{m.priced} of {m.positions} positions priced</span>
      </div>
      {m.asOf && <p className="d-note">Oldest quote: <time dateTime={m.asOf}>{m.asOf.slice(11,16)} UTC</time></p>}
    </>}
    <div className={styles.estimate}>
      <span className="d-note">Today’s change</span>
      {m.dailyRate===null || m.dailyCents===null ? <span className="d-note">Unavailable</span> : <>
        <b className={styles.change} data-tone={tone}>{appPercent.format(m.dailyRate)}</b>
        <span className={styles.change} data-tone={tone}>{money(m.dailyCents,true)}</span>
        <span className="d-note">{m.compared} of {m.positions} positions compared</span>
      </>}
    </div>
    <div className={styles.estimate}>
      <span className="d-note">Estimated change since purchase</span>
      {!gain ? <span className="d-note">Unavailable</span> : <>
        <b className={styles.change} data-tone={gain.cents>0?"up":gain.cents<0?"down":undefined}>{appPercent.format(gain.rate)}</b>
        <span>{money(gain.cents,true)}</span>
        <span className="d-note">{gain.compared} of {rows.length} with an estimated buy value and market quote</span>
      </>}
    </div>
    {tone && m.dailyRate!==null && <div className={styles.marketTrack} aria-hidden="true">
      <i className={styles.change} data-tone={tone} style={{width:Math.min(50,500*Math.abs(m.dailyRate))+"%"}}/>
    </div>}
  </div>;
}

function GroupedHoldings({rows,scroll=false,marketDay,reading}: {rows: readonly Holding[]; scroll?:boolean; marketDay?:PortfolioMarketDay|null; reading?:PortfolioDelayedReading}) {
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
      {reading && <MarketEstimate rows={group} reading={reading} scope={group[0].account}/>}
      <div className={scroll ? styles.tableScroll : undefined} role={scroll ? "region" : undefined} aria-label={scroll ? group[0].account + " holdings" : undefined} tabIndex={scroll ? 0 : undefined}>
      <table className={styles.table}>
        <thead><tr><th scope="col">Holding</th>{marketDay!==undefined&&<th scope="col">Daily change</th>}<th scope="col">Shares</th><th scope="col">Overall change</th><th scope="col" aria-label="Estimated bought value"><abbr title="Estimated bought value">B. value</abbr></th><th scope="col" aria-label={reading?"Current delayed market value":"Current recorded value"}><abbr title={reading?"Current delayed market value":"Current recorded value"}>C. value</abbr></th></tr></thead>
        <tbody>{group.map(row => {const start = estimateStartingCents(row);
          const quoted=reading?holdingMarketQuote(row,reading.marks,reading.now):null;
          const current=reading?(quoted?.valueCents??null):row.valueCents;
          const overall=reading?(quoted&&start!==null&&start>0?(quoted.valueCents-start)/start:undefined):
            row.appChangeBps===undefined?undefined:row.appChangeBps/10_000;
          const marketMove=holdingMarketMove(marketDay,row.label);
          const daily=marketMove?.bps;
          const dailyText=daily===undefined?null:appPercent.format(daily/10_000);
          return <tr key={row.label}>
          <th scope="row"><span className={styles.holdingName}><span className={styles.holdingMark} aria-hidden="true">{Array.from(row.label).slice(0,2).join("").toUpperCase()}</span><span title={row.label}>{row.label}</span></span></th>
          {marketDay!==undefined&&<td className={styles.change} data-tone={daily===undefined||daily===0?undefined:daily>0?"up":"down"}>
            {dailyText===null?<span aria-label="Daily change unavailable">—</span>:<span aria-label={dailyText+" daily change"+(marketMove?.provenance ? " · "+marketMove.provenance.text : "")}>
              {dailyText}<MarketMoveAttribution provenance={marketMove?.provenance} className={styles.dailyBasis}/>
            </span>}
          </td>}
          <td title={row.shares??undefined}>{formatHoldingShares(row.shares)}</td>
          <td className={styles.change} data-tone={overall === undefined || overall === 0 ? undefined : overall > 0 ? "up" : "down"}>
            {overall === undefined ? <span aria-label="Overall change unavailable">-</span> : appPercent.format(overall)}
          </td>
          <td>{start === null ? <span aria-label="Cannot estimate">—</span> : money(start)}</td><td>{current === null ? <span aria-label="Current value unavailable">-</span> : money(current)}</td>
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
  const ranked=[...accounts.values()].map(parts=>({parts,name:parts[0].account,
    cents:summarizeHoldingMarket(parts,reading.marks,reading.now).marketCents}))
    .sort((a,b)=>(b.cents??-1)-(a.cents??-1)||a.name.localeCompare(b.name));
  const known=ranked.reduce((sum,a)=>sum+(a.cents??0),0);
  return <section className={"d-block " + styles.card}>
    <div className={styles.sectionHead}><span className={styles.eyebrow}>Delayed market allocation</span><h2 className="d-h2">Where it sits</h2></div>
    {!ranked.length ? <p className="d-note">Add holdings to see your accounts.</p> : <>
      {!!known && <div className={styles.mixBar} aria-hidden="true">{ranked.map((a,i)=>
        a.cents!==null&&a.cents>0?<span key={a.name} data-color={i%3} style={{flexGrow:a.cents}}/>:null)}</div>}
      <ul className={styles.mixList}>{ranked.map((a,i) => <li key={a.name}>
        <span className={styles.mixDot} data-color={i%3} aria-hidden="true"/>
        <span><b>{a.name}</b><small>{a.parts.length} {a.parts.length===1?"position":"positions"}</small></span>
        <span>{known>0&&a.cents!==null&&<small>{(100*a.cents/known).toFixed(1)}% of priced value</small>}</span>
        <MarketEstimate rows={a.parts} reading={reading} scope={"Account mix: "+a.name} variant="account-mix"/>
      </li>)}</ul>
    </>}
  </section>;
}

export function PersonalHoldings({scope}: {scope:string}) {
  return <PortfolioCurrencyProvider scope={scope}><PersonalHoldingsView scope={scope}/></PortfolioCurrencyProvider>;
}

function PersonalHoldingsView({scope}: {scope:string}) {
  const {currency,rate,select} = usePortfolioCurrency();
  const storageKey = "radar:personal-holdings:v1:" + scope;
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
  let history: Snapshot[] | null = null;
  if (typeof raw !== "symbol") {
    try { history = readHistory(raw); }
    catch { /* Do not overwrite invalid saved data. */ }
  }
  const latest = history?.at(-1);
  const delayed = usePortfolioDelayedReading(latest?.rows ?? []);
  const marketDay=portfolioMarketDay(delayed.result,{includeRetained:true});
  const marketRows=latest?.rows.map(row=>{
    const value=holdingMarketQuote(row,delayed.result.marks,delayed.result.now)?.valueCents;
    return {...row,valueCents:value===undefined?null:Math.round(value)};
  });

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
      const next = putSnapshot(current,preview);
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
      <div className={styles.bento}>
        <section className={"d-block " + styles.card + " " + styles.chartCard} aria-label="Portfolio market value">
          {latest ? <MarketEstimate rows={latest.rows} reading={delayed.result} scope="Combined holdings" variant="headline"/> :
            <h2 className="d-h2">No holdings yet</h2>}
          {latest && <p className="d-note">Alpaca SIP regular-session quotes are at least 15 minutes delayed. Positions without a qualifying quote are excluded, not counted as zero. Today’s change compares the same positions with their prior close. Estimated change since purchase uses inferred buy values, not verified cost basis. Subtotals may differ by rounding. Cash is excluded.</p>}
          {currency==="KES" && <p className="d-note">{rate ? <>Displayed at {rate.rate} KES per USD. FX as of <time dateTime={rate.updatedAt}>{rate.updatedAt.slice(0,10)}</time>.</> : "KES conversion is unavailable."}</p>}
        </section>
        <AccountMix rows={latest?.rows ?? []} reading={delayed.result}/>
      </div>
      {latest && marketRows && <PortfolioSnowflake snapshot={{...latest,rows:marketRows}} marketWeighted/>}
      {latest && <PortfolioHeatmap snapshot={latest} delayed={delayed.result}/>}
      {latest && <section className={"d-block " + styles.card}>
        <div className={styles.sectionHead}><h2 className="d-h2">What you hold</h2></div>
        <p className="d-note">{marketDay?<>{marketDay.kind==="live"?"Daily change · 15-minute delay":"Daily change · last completed session"} · <time dateTime={marketDay.session}>{marketDay.session}</time></>:"Daily change unavailable."}</p>
        <GroupedHoldings rows={latest.rows} marketDay={marketDay} reading={delayed.result} scroll/>
      </section>}
      <section id="holdings-entry" className={"d-block " + styles.card + " " + styles.entry}>
        <div className={styles.sectionHead}><span className={styles.eyebrow}>Manual entry</span><h2 className="d-h2">{latest ? "Add a dated snapshot" : "Add your first snapshot"}</h2></div>
        <p>Enter your holdings as of one date. For a new purchase, copy the previous holdings, then enter updated shares and values before saving.</p>
        <p className="d-note">Saved to this browser on this Radar address only. No sync or broker connection. Clearing site data removes your snapshots.</p>
        <form className={styles.form} onSubmit={review}>
          <label>Snapshot date <input className="control" type="date" required value={day} onChange={e=>{setDay(e.target.value);setPreview(null);}}/></label>
          <label>Holdings <textarea className="control" rows={7} maxLength={maxImportLength} required value={draft} aria-describedby="holdings-format" onChange={e=>{setDraft(e.target.value);setPreview(null);}}/></label>
          <p id="holdings-format" className="d-note">One row per holding: account, holding label, shares, USD value, and an optional app change %. Commas or tabs work. Leave an unknown field blank.</p>
          <div className={styles.tabs}>
            {latest && <button className="d-btn" type="button" disabled={!!draft} onClick={()=>{setDraft(toDraft(latest.rows));setPreview(null);}}>Copy last holdings (not values)</button>}
            <button className="d-btn" type="submit">Review snapshot</button>
          </div>
        </form>
        {notice && <p role="status">{notice}</p>}
        {!!history.length && <details><summary>Saved snapshot history</summary><History history={history}/></details>}
        {preview && <div className={styles.preview}>
          <h3>Review · {preview.day}</h3>
          <p className="d-note">Known listed value: {formatHoldingMoney(withTotals(preview.rows).known,"USD",null)} · {withTotals(preview.rows).missing} missing values</p>
          <GroupedHoldings rows={preview.rows}/>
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
        <details className="d-note"><summary>How estimated values are calculated</summary><p>Estimated bought value is the recorded value divided by (1 + the app-reported change). It assumes that change was measured against what you paid. It is not verified cost basis or an account return.</p></details>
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
