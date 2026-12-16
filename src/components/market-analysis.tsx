"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { type HistorySeries, MAX_HISTORY_BYTES } from "../lib/history";
import {
  type MarketRegime, type RankedObservation, type RegimeResult,
  importAuthorizedAnalysisCsv, rankResearchUniverse, MAX_ANALYSIS_ASSETS,
} from "../lib/market-regime";
import styles from "./market-analysis.module.css";

const labels: Record<MarketRegime, string> = {
  bullish: "Bullish", bearish: "Bearish", sideways: "Sideways",
  "high-volatility": "High volatility", crisis: "Crisis", "insufficient-data": "Unavailable",
};
const formatPercent = (value: number | null | undefined) =>
  value === null || value === undefined ? "Unavailable" : (value * 100).toFixed(2) + "%";
const formatNumber = (value: number | null | undefined) =>
  value === null || value === undefined ? "Unavailable" : value.toFixed(1);
const dollars = (value: number) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", notation: value >= 1_000_000 ? "compact" : "standard", minimumFractionDigits: 0, maximumFractionDigits: 1,
}).format(value);

function RegimeCard({ result }: { result: RegimeResult }) {
  const m = result.metrics;
  return (
    <section className={`panel ${styles.section}`} aria-labelledby="regime-heading">
      <div className={styles.sectionHeading}>
        <div>
          <p className="eyebrow">Selected benchmark proxy</p>
          <h2 id="regime-heading" className="text-xl font-semibold">Market regime</h2>
        </div>
        <span className={styles.regime} data-regime={result.regime}>{labels[result.regime]}</span>
      </div>
      <p className={styles.reason} role="status">{result.reason}</p>
      {result.symbol && <p className="muted text-xs">
        {result.symbol} · {result.asOf ?? "No dated observation"} · Source as entered: {result.source ?? "Unavailable"} · Import time: {result.importedAt ?? "Unavailable"}
      </p>}
      <div className={styles.metrics}>
        {([
          ["Trend gap, SMA20 vs SMA50", formatPercent(m?.trendGap)],
          ["ATR14 relative to close", formatPercent(m?.atr14Pct)],
          ["20-return annualized volatility", formatPercent(m?.realizedVol20)],
          ["Current 61-close drawdown", formatPercent(m?.drawdown60)],
          ["60-observation price return", formatPercent(m?.return60)],
          ["20-row median daily dollar volume", m ? dollars(m.medianDollarVolume20) : "Unavailable"],
        ] as const).map(([label, value]) => (
          <div className={styles.metric} key={label}>
            <span className="muted text-xs">{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <p className="muted text-xs">Describes the selected dated benchmark only. An individual security is not evidence of the whole market; the source, adjustment and market calendar are not independently verified.</p>
    </section>
  );
}

function RankRow({ item }: { item: RankedObservation }) {
  return (
    <tr>
      <td>{item.rank}</td>
      <th scope="row">{item.symbol}<p className="muted text-xs">{item.asOf}</p></th>
      <td><strong className={styles.score}>{formatNumber(item.score)}</strong><span className="muted"> / 100</span></td>
      <td>{formatNumber(item.components.relativeMomentum)} / 40</td>
      <td>{formatNumber(item.components.trend)} / 20</td>
      <td>{formatNumber(item.components.stability)} / 25</td>
      <td>{formatNumber(item.components.liquidity)} / 15</td>
      <td>{formatPercent(item.relativeReturn)}</td>
      <td>{formatPercent(item.metrics.realizedVol20)}</td>
      <td>{dollars(item.metrics.medianDollarVolume20)}</td>
      <td><span className="badge" data-status="unavailable">Unclassified</span></td>
      <td className={styles.sourceCell}>{item.source}<p className="muted text-xs">Split-adjusted · Imported {item.importedAt}</p></td>
    </tr>
  );
}

export function MarketAnalysis() {
  const [benchmark, setBenchmark] = useState<HistorySeries | null>(null);
  const [candidates, setCandidates] = useState<HistorySeries[]>([]);
  const [asOf, setAsOf] = useState("");
  const [declared, setDeclared] = useState(false);
  const [kind, setKind] = useState<"benchmark" | "candidate">("benchmark");
  const [symbol, setSymbol] = useState("");
  const [source, setSource] = useState("");
  const [adjustment, setAdjustment] = useState("");
  const [usd, setUsd] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const result = useMemo(() => rankResearchUniverse(benchmark, candidates,
    { asOf: asOf || undefined, universeDeclared: declared }), [benchmark, candidates, asOf, declared]);

  async function importFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setMessage("");
    if (!file) { setError("Select a CSV file."); return; }
    if (file.size > MAX_HISTORY_BYTES) { setError("CSV exceeds the 1 MiB limit."); return; }
    if (!authorized || !usd) { setError("Confirm authorization and USD price columns."); return; }
    if (kind === "candidate" && candidates.length >= MAX_ANALYSIS_ASSETS) {
      setError("Remove a candidate before adding another; maximum 20."); return;
    }
    setBusy(true);
    try {
      const imported = importAuthorizedAnalysisCsv(await file.text(), {
        symbol, source, adjustment, currency: usd ? "USD" : "", authorized,
      });
      if (kind === "benchmark") {
        if (candidates.some(candidate => candidate.metadata.symbol === imported.metadata.symbol)) {
          throw new Error("Remove that symbol from candidates before making it the benchmark.");
        }
        setBenchmark(imported);
        setAsOf(imported.bars.at(-1)?.date ?? "");
        setKind("candidate");
      } else {
        if (benchmark?.metadata.symbol === imported.metadata.symbol ||
          candidates.some(candidate => candidate.metadata.symbol === imported.metadata.symbol)) {
          throw new Error("This symbol is already in the selected files. Remove it before reimporting.");
        }
        setCandidates(items => [...items, imported]);
      }
      setDeclared(false);
      setMessage(`Imported ${imported.metadata.symbol}: ${imported.bars.length} dated observations. No upload.`);
      setSymbol("");
      setFile(null);
      setAuthorized(false);
      if (inputRef.current) inputRef.current.value = "";
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not read the selected CSV.");
    } finally { setBusy(false); }
  }

  function clearAll() {
    setBenchmark(null);
    setCandidates([]);
    setFile(null);
    setAsOf("");
    setDeclared(false);
    setAuthorized(false);
    setUsd(false);
    setSymbol("");
    setSource("");
    setAdjustment("");
    setError("");
    setKind("benchmark");
    setMessage("All locally imported analysis data cleared.");
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className={styles.workspace}>
      <div className={styles.setup}>
        <section className={`panel ${styles.section}`} aria-labelledby="analysis-import-heading">
          <p className="eyebrow">Local data workspace</p>
          <h2 id="analysis-import-heading" className="text-xl font-semibold">Import benchmark and candidate files</h2>
          <p className="muted text-sm">One authorized USD daily OHLCV CSV per symbol. Add the benchmark first, then up to 20 candidate stocks from the same declared source.</p>
          <form onSubmit={importFile} className={styles.form}>
            <fieldset disabled={busy} className={styles.fields}>
              <label className={styles.field}><span>Purpose</span>
                <select className="control" value={kind} onChange={event => setKind(event.target.value as "benchmark" | "candidate")}>
                  <option value="benchmark">{benchmark ? "Replace benchmark file" : "Benchmark proxy"}</option>
                  <option value="candidate">Candidate stock</option>
                </select>
              </label>
              <label className={styles.field}><span>Symbol</span><input className="control" value={symbol} onChange={event => setSymbol(event.target.value)} required maxLength={12} autoComplete="off" placeholder="Symbol from your file" /></label>
              <label className={styles.field}><span>Data source as documented</span><input className="control" value={source} onChange={event => setSource(event.target.value)} maxLength={120} required autoComplete="off" placeholder="Authorized provider or export" /></label>
              <label className={styles.field}><span>Adjustment basis (price and volume)</span>
                <select className="control" value={adjustment} onChange={event => setAdjustment(event.target.value)} required>
                  <option value="">Choose actual documented basis</option>
                  <option value="split-adjusted">Split-adjusted OHLCV, excluding dividends</option>
                  <option value="unadjusted">Unadjusted (analysis unavailable)</option>
                  <option value="unknown">Unknown (analysis unavailable)</option>
                </select>
              </label>
              <label className={styles.field}><span>CSV file</span><input ref={inputRef} className={styles.file} type="file" accept=".csv,text/csv" required onChange={event => setFile(event.target.files?.[0] ?? null)} /></label>
              <label className={styles.check}><input type="checkbox" checked={usd} onChange={event => setUsd(event.target.checked)} required /> USD prices and completed daily observations.</label>
              <label className={styles.check}><input type="checkbox" checked={authorized} onChange={event => setAuthorized(event.target.checked)} required /> I have authorization to use this export.</label>
            </fieldset>
            {error && <p className={styles.error} role="alert">{error} Existing imports are unchanged.</p>}
            <div className={styles.actions}>
              <button className="action" type="submit" disabled={busy}>{busy ? "Reading CSV…" : kind === "benchmark" ? "Import benchmark locally" : "Add candidate locally"}</button>
              {(benchmark || candidates.length > 0) && <button className="control" type="button" disabled={busy} onClick={clearAll}>Clear local files</button>}
            </div>
            <p className="muted text-xs" role="status">{message}</p>
          </form>
          <p className={styles.privacy}>Files and analysis stay in this tab. No upload, storage, brokerage connection or automatic action. Clearing the workspace or reloading discards the results.</p>
        </section>

        <aside className={`panel ${styles.section}`} aria-labelledby="measurement-guide">
          <p className="eyebrow">Evidence requirements</p>
          <h2 id="measurement-guide" className="text-lg font-semibold">Comparable daily observations</h2>
          <div className={styles.code}><code>date,open,high,low,close,volume,symbol</code></div>
          <ul className={styles.list}>
            <li>61 complete dated rows per measurement, 1 MiB and 10,000 rows per file. Symbol column may be omitted.</li>
            <li>Split-adjusted OHLCV, USD, finite prices, positive whole volume. Dividends excluded.</li>
            <li>All ranked stocks require the benchmark&apos;s exact 61 measurement dates and source label; missing rows are never filled.</li>
            <li>Invalid rows, long unexplained gaps and insufficient coverage make results unavailable. Calendar completeness cannot be certified from these files.</li>
            <li>Rankings are descriptive price/volume evidence, not predictions, stock recommendations or alerts.</li>
          </ul>
          <div className={styles.form}>
            <label className={styles.field}><span>Evaluate as of a benchmark observation (date)</span>
              <input className="control" type="date" value={asOf} disabled={!benchmark || busy}
                min={benchmark?.bars[0]?.date} max={benchmark?.bars.at(-1)?.date}
                onChange={event => setAsOf(event.target.value)} />
            </label>
            <p className="muted text-xs">Only observations on or before this date enter calculation. You can select an earlier date for research; unsupported dates do not fall back to stale values.</p>
            {benchmark && <button className="control" type="button" disabled={busy} onClick={() => setAsOf(benchmark.bars.at(-1)!.date)}>Use latest imported observation</button>}
          </div>
        </aside>
      </div>

      <section className={`panel ${styles.section}`} aria-labelledby="selected-files">
        <h2 id="selected-files" className="text-lg font-semibold">Selected local files</h2>
        {benchmark || candidates.length ? (
          <div className={styles.fileList}>
            {benchmark && <div className={styles.fileRow}>
              <div><span className="badge">Benchmark</span><strong>{benchmark.metadata.symbol}</strong><p className="muted text-xs">{benchmark.bars[0].date} to {benchmark.bars.at(-1)!.date} · {benchmark.bars.length} observations · {benchmark.metadata.source}</p></div>
              <button className="control" type="button" disabled={busy} onClick={() => {setBenchmark(null); setAsOf(""); setDeclared(false);}}>Remove benchmark</button>
            </div>}
            {candidates.map(item => (
              <div className={styles.fileRow} key={item.metadata.symbol}>
                <div><span className="badge">Candidate</span><strong>{item.metadata.symbol}</strong><p className="muted text-xs">{item.bars[0].date} to {item.bars.at(-1)!.date} · {item.bars.length} observations · {item.metadata.source}</p></div>
                <button className="control" type="button" disabled={busy} onClick={() => {setCandidates(items => items.filter(s => s.metadata.symbol !== item.metadata.symbol)); setDeclared(false);}}>Remove {item.metadata.symbol}</button>
              </div>
            ))}
          </div>
        ) : <p className={styles.empty}>No files imported. Analysis is unavailable until you supply dated observations.</p>}
        <label className={styles.check}><input type="checkbox" disabled={busy || candidates.length < 3} checked={declared} onChange={event => setDeclared(event.target.checked)} />
          I explicitly declare all submitted candidates as the comparable subset for breadth (minimum three). This is not independently verified exchange-wide coverage.
        </label>
      </section>

      <div className={styles.summary}>
        <RegimeCard result={result.benchmark} />
        <section className={`panel ${styles.section}`} aria-labelledby="breadth-heading">
          <p className="eyebrow">Supplied subset only</p>
          <h2 id="breadth-heading" className="text-xl font-semibold">Market breadth</h2>
          <strong className={styles.breadthValue}>{formatPercent(result.breadth.percentAboveSma50)}</strong>
          <p className="muted text-sm">Share of explicitly supplied comparable candidates above SMA50.</p>
          <div className={styles.metric}><span className="muted text-xs">Comparable candidates</span><strong>{result.breadth.comparable} / {result.breadth.submitted}</strong></div>
          <p className={styles.reason}>{result.breadth.reason}</p>
          {result.breadth.aboveSma50 !== null && <p className="muted text-xs">{result.breadth.aboveSma50} of {result.breadth.submitted} submitted candidates above SMA50. No market-wide inference.</p>}
        </section>
      </div>

      <section className={`panel ${styles.section}`} aria-labelledby="ranking-heading">
        <div className={styles.sectionHeading}>
          <div><p className="eyebrow">Measured price and volume evidence</p><h2 id="ranking-heading" className="text-xl font-semibold">Research ranking</h2></div>
          <span className="badge">{result.ranked.length} eligible / {result.breadth.submitted} submitted</span>
        </div>
        <p className="muted text-sm">Fixed 0–100 points, comparable subset only. No fundamental quality assessment, suitability conclusion, target price or buy signal.</p>
        {result.ranked.length ? <div className={styles.tableScroll} role="region" tabIndex={0} aria-label="Scrollable research ranking">
          <table className="data-table">
            <caption className="sr-only">Local comparison scores and supporting features as of {result.benchmark.asOf}.</caption>
            <thead><tr>
              <th scope="col">Rank</th><th scope="col">Symbol / date</th><th scope="col">Evidence score</th>
              <th scope="col">Momentum</th><th scope="col">Trend</th><th scope="col">Stability</th><th scope="col">Liquidity</th>
              <th scope="col">Relative return</th><th scope="col">Realized volatility</th><th scope="col">Median dollar volume</th>
              <th scope="col">Established/speculative</th><th scope="col">Source / basis</th>
            </tr></thead>
            <tbody>{result.ranked.map(item => <RankRow item={item} key={item.symbol} />)}</tbody>
          </table>
        </div> : <div className={styles.empty}>Rankings unavailable. Import a valid benchmark and comparable candidate files; no sample prices or placeholder scores are displayed.</div>}
        {result.excluded.length > 0 && <div><h3 className="font-semibold text-sm">Excluded from ranking</h3><ul className={styles.exclusions}>
          {result.excluded.map((item, index) => <li key={item.symbol + index}><strong>{item.symbol}</strong><span>{item.reason}</span></li>)}
        </ul></div>}
        <p className="muted text-sm">Established vs speculative classification is unavailable for all candidates. Price and volume alone cannot establish revenue quality, profitability, leverage, dilution or clinical risk. Auditable dated fundamentals would be required.</p>
        <details className={styles.details}>
          <summary>Read the measurement rules and score formula</summary>
          <div className={styles.formula}>
            <h3>Regime priority</h3>
            <ol className={styles.list}>
              <li>Crisis: current 61-close drawdown ≥20%, or annualized volatility ≥60% and ATR/close ≥5%.</li>
              <li>High volatility: annualized volatility ≥35% or ATR/close ≥3%.</li>
              <li>Bullish: close &gt; SMA50 and SMA20/SMA50 − 1 ≥1%.</li>
              <li>Bearish: close &lt; SMA50 and SMA20/SMA50 − 1 ≤−1%.</li>
              <li>Sideways: otherwise, when measurements are available.</li>
            </ol>
            <p>ATR14 is a simple mean of 14 true ranges; volatility uses population standard deviation of 20 log returns × √252. The rules are fixed research definitions, not forecasts.</p>
            <h3>Scoring (clamp limits each input to 0–1)</h3>
            <ul className={styles.list}>
              <li>Momentum 40 × clamp((60-observation return minus benchmark return + 0.20) / 0.40).</li>
              <li>Trend 20 × clamp((SMA20/SMA50 − 1 + 0.05) / 0.10).</li>
              <li>Stability 25 × clamp(1 − annualized realized volatility / 0.60).</li>
              <li>Liquidity 15 × clamp((20-observation median dollar volume − 100,000) / 9,900,000). Rank only if median volume is at least USD 100,000.</li>
            </ul>
            <p>Rank by descending sum, then symbol on ties. These arbitrary, transparent measurement weights have not been empirically validated.</p>
          </div>
        </details>
      </section>
    </div>
  );
}
