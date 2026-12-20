"use client";
import Link from "next/link";
import {useEffect, useRef, useState, useSyncExternalStore, type FormEvent} from "react";
import {date, maxImportLength, parseRows, putSnapshot, readHistory, toDraft, withTotals, type Holding, type Snapshot} from "@/lib/personal-holdings";
import styles from "./personal-holdings.module.css";

const updateEvent = "radar-holdings-saved";
const usd = (cents: number) => new Intl.NumberFormat("en-US", {style:"currency", currency:"USD"}).format(cents / 100);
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

function GroupedHoldings({rows}: {rows: readonly Holding[]}) {
  const groups = new Map<string, Holding[]>();
  for (const row of rows) {
    const group = row.account.toLowerCase();
    groups.set(group,[...groups.get(group) ?? [],row]);
  }
  return <div className={styles.groups}>{[...groups.values()].map(group => {
    const totals = withTotals(group);
    return <section key={group[0].account}>
      <h3>{group[0].account}</h3>
      <p className="d-note">{totals.total === null ? usd(totals.known) + " known · " + totals.missing + " missing" : usd(totals.total)}</p>
      <table className={styles.table}>
        <thead><tr><th scope="col">Holding</th><th scope="col">Shares</th><th scope="col">Value USD</th></tr></thead>
        <tbody>{group.map(row => <tr key={row.label}>
          <th scope="row">{row.label}</th><td>{row.shares ?? "Unknown"}</td><td>{row.valueCents === null ? "Unknown" : usd(row.valueCents)}</td>
        </tr>)}</tbody>
      </table>
    </section>;
  })}</div>;
}

function History({history}: {history: readonly Snapshot[]}) {
  const points = history.map(({day,rows}) => ({day,value:withTotals(rows).total}));
  const values = points.flatMap(p => p.value === null ? [] : [p.value]);
  if (values.length < 2) return <p className="d-note">Save two dated snapshots with all position values to see a chart.</p>;
  const min = Math.min(...values), max = Math.max(...values);
  const elapsed = Date.parse(points.at(-1)!.day) - Date.parse(points[0].day);
  const xs = points.map(p => 10 + 980 * (Date.parse(p.day) - Date.parse(points[0].day)) / elapsed);
  const ys = points.map(p => p.value === null ? null : 150 - 130 * (p.value - min) / (max - min || 1));
  return <figure className={styles.figure}>
    <svg viewBox="0 0 1000 170" preserveAspectRatio="none" role="img" aria-label="Recorded holdings values over time">
      {ys.map((y,i) => y === null ? null : <g key={points[i].day}>
        {i > 0 && ys[i-1] !== null && <line x1={xs[i-1]} y1={ys[i-1]!} x2={xs[i]} y2={y} stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>}
        <circle cx={xs[i]} cy={y} r="4" fill="currentColor"><title>{points[i].day + ": " + usd(points[i].value!)}</title></circle>
      </g>)}
    </svg>
    <figcaption>{points[0].day} to {points.at(-1)!.day}. Gaps mean a position value was missing.</figcaption>
    <details><summary>Recorded values by date</summary><ol>{points.map(p => <li key={p.day}>{p.day}: {p.value === null ? "Incomplete" : usd(p.value)}</li>)}</ol></details>
  </figure>;
}

export function PersonalHoldings({scope}: {scope:string}) {
  const storageKey = "radar:personal-holdings:v1:" + scope;
  const [day,setDay] = useState("");
  const [draft,setDraft] = useState("");
  const [preview,setPreview] = useState<Snapshot | null>(null);
  const [notice,setNotice] = useState("");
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
  const totals = latest ? withTotals(latest.rows) : null;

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
      <Link className="d-btn" href="/portfolio" prefetch={false}>Practice portfolio</Link>
      <span className="d-btn" aria-current="page">My Holdings</span>
    </nav>
    <section className={"d-block " + styles.card} aria-labelledby="holdings-title">
      <p className="d-note">Private · Manual tracking</p>
      <h1 id="holdings-title" className="d-h2">My Holdings</h1>
      <p>Saved only in this browser on this Radar address. It does not sync, and clearing site data removes it. Use a trusted browser profile.</p>
      {totals && latest && <div className={styles.total}>
        <span>{totals.total === null ? "Known position value" : "Listed position value"}</span>
        <strong>{usd(totals.known)}</strong>
        <p className="d-note">As of {latest.day} · Excludes account cash{totals.missing ? " · " + totals.missing + " unknown values" : ""}</p>
      </div>}
    </section>
    {raw === loading && <p role="status">Loading saved snapshots…</p>}
    {raw !== loading && !history && <p role="alert">Holdings storage is unavailable or unreadable. No data was changed.</p>}
    {history && <>
      <section className={"d-block " + styles.card}>
        <h2 className="d-h2">Recorded value</h2>
        <p className="d-note">These are recorded position values, not investment gains. New purchases or withdrawals can change them.</p>
        <History history={history}/>
        {latest && <GroupedHoldings rows={latest.rows}/>}
      </section>
      <section className={"d-block " + styles.card}>
        <h2 className="d-h2">{latest ? "Add a dated snapshot" : "Add your first snapshot"}</h2>
        <p>Enter your holdings as of one date. For a new purchase, copy the previous holdings, then enter updated shares and values before saving.</p>
        <form className={styles.form} onSubmit={review}>
          <label>Snapshot date <input className="control" type="date" required value={day} onChange={e=>{setDay(e.target.value);setPreview(null);}}/></label>
          <label>Holdings <textarea className="control" rows={7} maxLength={maxImportLength} required value={draft} aria-describedby="holdings-format" onChange={e=>{setDraft(e.target.value);setPreview(null);}}/></label>
          <p id="holdings-format" className="d-note">One row per holding: account, holding label, shares, USD value. Commas or tabs work. Leave an unknown field blank.</p>
          <div className={styles.tabs}>
            {latest && <button className="d-btn" type="button" disabled={!!draft} onClick={()=>{setDraft(toDraft(latest.rows));setPreview(null);}}>Copy last holdings (not values)</button>}
            <button className="d-btn" type="submit">Review snapshot</button>
          </div>
        </form>
        {notice && <p role="status">{notice}</p>}
        {preview && <div className={styles.preview}>
          <h3>Review · {preview.day}</h3>
          <p className="d-note">Known listed value: {usd(withTotals(preview.rows).known)} · {withTotals(preview.rows).missing} missing values</p>
          <GroupedHoldings rows={preview.rows}/>
          <button className="d-btn" type="button" onClick={save}>Save to this browser</button>
        </div>}
      </section>
    </>}
  </div>;
}
