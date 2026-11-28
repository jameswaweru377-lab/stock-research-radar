"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  actionCsvHeader,
  corporateActionTypes,
  importCorporateActions,
  reconcileSplitReturn,
  MAX_ACTION_BYTES,
  type ActionDataset,
  type ReconciliationInput,
  type ReconciliationResult,
} from "@/lib/market-evidence";
import styles from "./market-evidence.module.css";

const blankInputs: Omit<ReconciliationInput, "symbol" | "currency"> = {
  source: "", basis: "", startDate: "", endDate: "", startClose: "", endClose: "",
  coverageSource: "", coverageReviewed: false,
};

export function MarketEvidence() {
  const [symbol, setSymbol] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dataset, setDataset] = useState<ActionDataset | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [input, setInput] = useState(blankInputs);
  const [usd, setUsd] = useState(false);
  const [result, setResult] = useState<ReconciliationResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function importFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !file) return;
    if (file.size > MAX_ACTION_BYTES) { setError("Corporate action CSV exceeds 256 KiB."); return; }
    setBusy(true);
    setError("");
    try {
      const imported = importCorporateActions(await file.text(), symbol);
      setDataset(imported);
      setInput(blankInputs);
      setUsd(false);
      setResult(null);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Unable to read the CSV.");
    } finally { setBusy(false); }
  }

  function update<F extends keyof typeof blankInputs>(field: F, value: (typeof blankInputs)[F]) {
    setInput(previous => ({ ...previous, ...(field !== "coverageReviewed" ? { coverageReviewed: false } : {}), [field]: value }));
    setResult(null);
  }

  function clear() {
    setDataset(null);
    setResult(null);
    setError("");
    setInput(blankInputs);
    setUsd(false);
    setFile(null);
    setSymbol("");
    if (inputRef.current) inputRef.current.value = "";
  }

  function template() {
    const href = URL.createObjectURL(new Blob([actionCsvHeader + "\n"], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = "corporate-action-evidence-template.csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(reconcileSplitReturn({ ...input, symbol: dataset?.symbol ?? symbol, currency: usd ? "USD" : "" }, dataset));
  }

  return (
    <div className={styles.workspace}>
      <section className={`panel ${styles.panel}`} aria-labelledby="market-sources-title">
        <div className={styles.sectionHead}>
          <div><p className="eyebrow">Coverage boundaries</p><h2 id="market-sources-title" className="text-xl font-semibold">What the available sources cover</h2></div>
          <span className="badge">Research only</span>
        </div>
        <div className={styles.sourceCards}>
          <article><span className="badge" data-status="imported">Optional provider</span><h3>Alpaca IEX</h3><p className="muted text-sm">Account and market-data configuration needed. IEX is a single exchange. The historical export uses split-only price and volume adjustments, not total returns.</p><Link href="/history" className={styles.link}>Open historical workspace</Link><a href="https://docs.alpaca.markets/us/reference/stockbars" className={styles.link} target="_blank" rel="noreferrer">Provider documentation</a></article>
          <article><span className="badge">Primary filings</span><h3>SEC EDGAR</h3><p className="muted text-sm">Issuer disclosures and XBRL facts. Filings can document specific events but do not establish complete corporate-action coverage or supply stock quotes.</p><a href="https://www.sec.gov/search-filings" className={styles.link} target="_blank" rel="noreferrer">Find issuer filings</a><a href="https://www.sec.gov/search-filings/edgar-application-programming-interfaces" className={styles.link} target="_blank" rel="noreferrer">SEC API documentation</a></article>
          <article><span className="badge" data-status="unavailable">No feed configured here</span><h3>Corporate action coverage</h3><p className="muted text-sm">This page does not fetch or infer a complete event calendar. Use an authorized export or your own reviewed records with public evidence links.</p><Link href="/data-coverage" className={styles.link}>View app data coverage</Link></article>
        </div>
      </section>

      <div className={styles.setup}>
        <section className={`panel ${styles.panel}`} aria-labelledby="action-import-title">
          <h2 id="action-import-title" className="text-xl font-semibold">1. Import corporate action evidence</h2>
          <p className="muted text-sm">Choose a CSV for one stock. Evidence rows must identify historical events and documents. The app checks their format and consistency, not their authenticity.</p>
          <form onSubmit={importFile} className={styles.form}>
            <fieldset disabled={busy} className={styles.form}>
              <label className={styles.field}>Stock symbol<input value={symbol} onChange={event => setSymbol(event.target.value)} className="control" maxLength={12} required placeholder="EXEL" autoComplete="off" /></label>
              <label className={styles.field}>Corporate action CSV<input className={styles.file} ref={inputRef} type="file" accept=".csv,text/csv" onChange={event => setFile(event.target.files?.[0] ?? null)} required /></label>
              <p className="muted text-xs">Up to 256 KiB, 1,000 rows. Header-only CSVs can document no reported events, but do not prove absence.</p>
            </fieldset>
            {error && <p role="alert" className={styles.error}>{error}{dataset ? " The previous dataset is unchanged." : ""}</p>}
            <div className={styles.buttons}>
              <button type="submit" className="action" disabled={busy}>{busy ? "Validating…" : "Import evidence locally"}</button>
              <button type="button" className="control" onClick={template}>Download blank template</button>
              {dataset && <button type="button" className="control" onClick={clear} disabled={busy}>Clear data</button>}
            </div>
          </form>
          <p className={styles.privacy}>No corporate action file, source labels or endpoint prices are uploaded or stored. Clear data or a full page reload discards this tab&apos;s imported data.</p>
          <p role="status" className="text-sm font-semibold">{dataset ? `${dataset.events.length} imported event records for ${dataset.symbol}` : "No evidence imported. Reconciliation is unavailable."}</p>
        </section>
        <aside className={`panel ${styles.panel}`} aria-label="Corporate action CSV format">
          <h2 className="text-xl font-semibold">What to include</h2>
          <code className={styles.headerCode}>{actionCsvHeader}</code>
          <ul className={styles.list}>
            <li><strong>event_type:</strong> {corporateActionTypes.join(", ")}.</li>
            <li><strong>effective_date:</strong> first trading date on the new basis for a split, ex-date for a dividend. Use completed YYYY-MM-DD dates. <strong>evidence_date:</strong> publication or filing date of the supporting evidence.</li>
            <li><strong>source_kind:</strong> sec-filing, issuer-ir, exchange-notice, or authorized-provider. Use a public HTTPS source_url; SEC filings require a direct official archive document link.</li>
            <li><strong>new_shares, old_shares:</strong> new-for-old positive whole shares, only for forward or reverse splits. For cash dividends, specify cash_dividend_usd per share, up to 8 decimal places.</li>
            <li>Leave fields not applicable to an event blank. Resolve duplicate or conflicting events before importing.</li>
          </ul>
        </aside>
      </div>

      {dataset && (
        <section className={`panel ${styles.panel}`} aria-labelledby="event-records-title">
          <div className={styles.sectionHead}>
            <div><h2 id="event-records-title" className="text-xl font-semibold">Imported corporate action records</h2><p className="muted text-xs">{dataset.symbol} · Imported <time dateTime={dataset.importedAt}>{dataset.importedAt}</time> · User-supplied, not independently verified</p></div>
            <span className="badge" data-status="imported">Imported</span>
          </div>
          {dataset.events.length > 0 ? <div className={styles.tableScroll} role="region" tabIndex={0} aria-label="Scrollable evidence table">
            <table className="data-table">
              <caption className="sr-only">Corporate action evidence for {dataset.symbol}</caption>
              <thead><tr><th scope="col">Effective date</th><th scope="col">Event</th><th scope="col">Reported terms</th><th scope="col">Evidence date</th><th scope="col">Source as entered</th></tr></thead>
              <tbody>{dataset.events.map(action => <tr key={action.effectiveDate + action.type}>
                <th scope="row">{action.effectiveDate}</th><td>{action.type.replaceAll("_", " ")}</td>
                <td>{action.newShares && action.oldShares ? `${action.newShares} for ${action.oldShares}` : action.cashDividendUsd ? `$${action.cashDividendUsd} / share` : "Not applicable"}</td>
                <td>{action.evidenceDate}</td><td><span className="muted">{action.sourceKind}</span> · <a className={styles.link} href={action.sourceUrl} target="_blank" rel="noreferrer" title={action.sourceUrl}>{new URL(action.sourceUrl).hostname}</a></td>
              </tr>)}</tbody>
            </table>
          </div> : <p className={styles.empty}>No events reported in this CSV. A reviewed complete source history is still required before reconciling prices.</p>}
        </section>
      )}

      <section className={`panel ${styles.panel}`} aria-labelledby="reconciliation-title">
        <div className={styles.sectionHead}>
          <div><h2 id="reconciliation-title" className="text-xl font-semibold">2. Reconcile split-only price change</h2>
          <p className="muted text-sm">Enter exact USD endpoint closes from the same documented historical series, for the same security. Use dates after you have reviewed the recorded events.</p></div>
          <Link href="/history" className="control inline-flex items-center">Inspect historical prices</Link>
        </div>
        {!dataset ? <p className={styles.empty}>Import action evidence above to unlock this audit. No split or adjusted price return is assumed in the absence of evidence.</p> : <form onSubmit={calculate} className={styles.form}>
          <div className={styles.calculationFields}>
            <label className={styles.field}>Security<input className="control" value={dataset.symbol} readOnly /></label>
            <label className={styles.field}>Endpoint price source<input className="control" required maxLength={120} value={input.source} onChange={event => update("source", event.target.value)} placeholder="Authorized historical export or Alpaca IEX" autoComplete="off" /></label>
            <label className={styles.field}>Price adjustment basis<select className="control" required value={input.basis} onChange={event => update("basis", event.target.value)}>
              <option value="">Choose documented basis</option><option value="unadjusted">Unadjusted / raw closes</option><option value="split-adjusted">Split-adjusted only</option><option value="unknown">Unknown / dividends or other adjustments</option>
            </select></label>
            <label className={styles.field}>Starting close date<input className="control" type="date" required value={input.startDate} onChange={event => update("startDate", event.target.value)} /></label>
            <label className={styles.field}>Ending close date<input className="control" type="date" required value={input.endDate} onChange={event => update("endDate", event.target.value)} /></label>
            <label className={styles.field}>Starting close (USD)<input className="control" inputMode="decimal" required maxLength={21} value={input.startClose} onChange={event => update("startClose", event.target.value)} placeholder="Exact decimal from source" autoComplete="off" /></label>
            <label className={styles.field}>Ending close (USD)<input className="control" inputMode="decimal" required maxLength={21} value={input.endClose} onChange={event => update("endClose", event.target.value)} placeholder="Exact decimal from source" autoComplete="off" /></label>
            <label className={styles.field}>Sources reviewed for event completeness<input className="control" required maxLength={200} value={input.coverageSource} onChange={event => update("coverageSource", event.target.value)} placeholder="Source names and exact coverage reviewed" autoComplete="off" /></label>
          </div>
          <label className={styles.check}><input type="checkbox" checked={usd} onChange={event => { setUsd(event.target.checked); setResult(null); setInput(previous => ({ ...previous, coverageReviewed: false })); }} /><span>I confirm both endpoint closes are in USD on the same documented adjustment basis.</span></label>
          <label className={styles.check}><input type="checkbox" checked={input.coverageReviewed} onChange={event => update("coverageReviewed", event.target.checked)} /><span>I reviewed complete corporate-action evidence and checked this is the same security across this exact interval. I have documented any relevant split, dividend, symbol change, merger, or other action.</span></label>
          <div className={styles.buttons}><button type="submit" className="action">Check price reconciliation</button></div>
        </form>}
        {result && <div className={styles.result} role="status">
          <span className="badge" data-status={result.status}>{result.status === "imported" ? "Conditional, user-supplied" : "Unavailable"}</span>
          <h3>{result.percent === null ? "Unavailable" : result.percent + "%"}</h3>
          <p>{result.reason}</p>
          {result.percent !== null && <dl className={styles.resultFacts}>
            <div><dt>Observation dates</dt><dd>{result.startDate} to {result.asOf}</dd></div>
            <div><dt>Price source</dt><dd>{result.source}</dd></div>
            <div><dt>Corporate-action coverage reviewed</dt><dd>{result.coverageSource}</dd></div>
            <div><dt>Calculated locally (UTC)</dt><dd>{result.retrievedAt}</dd></div>
            <div><dt>Adjustment method</dt><dd>{result.adjustmentMethod === "source-split-adjusted" ? "Already split-adjusted; no second adjustment" : "Raw endpoint closes × exact new-for-old split ratio"}</dd></div>
            <div><dt>Documented in-range events</dt><dd>{result.inRangeEvents} events · {result.appliedSplits} splits applied · {result.documentedDividends} cash dividends excluded</dd></div>
          </dl>}
        </div>}
        <p className="muted text-xs">The calculation compares two historical closes. Forward and reverse split ratios are applied only to raw data, only for events after the starting close through the ending close. Symbol changes, mergers, stock dividends and spin-offs within the interval block the calculation. No dividends are reinvested, no future results are predicted, and session coverage is not independently established.</p>
      </section>
    </div>
  );
}
