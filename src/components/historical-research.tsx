"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  historyChart,
  importHistoryCsv,
  MAX_HISTORY_BYTES,
  summarizeHistory,
  type HistorySeries,
} from "@/lib/history";
import type { DataResult } from "@/lib/data/types";
import styles from "./historical-research.module.css";

const priceFormatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 6 });
const countFormatter = new Intl.NumberFormat("en-US");
const pageSize = 25;
const adjustmentLabels = {
  "split-adjusted": "Split-adjusted (not dividends)",
  unadjusted: "Unadjusted",
  unknown: "Unknown adjustment basis",
};

function price(value: number | null) {
  if (value === null) return "Unavailable";
  if (value < 0.000001 || value >= 1e15) return "$" + value.toExponential(3);
  return priceFormatter.format(value);
}

function percent(value: number | null) {
  if (value === null) return "Unavailable";
  return (Math.abs(value) >= 1e6 ? value.toExponential(3) : value.toFixed(2)) + "%";
}

function Metric({ label, metric, format = price }: { label: string; metric: DataResult<number>; format?: (value: number | null) => string }) {
  return (
    <article className={styles.metric}>
      <p className="muted text-xs font-semibold">{label}</p>
      <p className={styles.metricValue}>{format(metric.data)}</p>
      <p className="muted text-xs">{metric.notes?.join(" ")}</p>
    </article>
  );
}

function HistoryResults({ series }: { series: HistorySeries }) {
  const [page, setPage] = useState(0);
  const summary = useMemo(() => summarizeHistory(series), [series]);
  const chart = useMemo(() => historyChart(series.bars, 800, 240), [series]);
  const first = series.bars[0].date;
  const last = series.bars.at(-1)!.date;
  const pageCount = Math.ceil(series.bars.length / pageSize);
  const rows = series.bars.slice(Math.max(0, series.bars.length - (page + 1) * pageSize), series.bars.length - page * pageSize).reverse();

  return (
    <div className={styles.results}>
      <section className={`panel ${styles.provenance}`} aria-label="Imported dataset provenance">
        <div>
          <p className="eyebrow">Imported dataset</p>
          <h2 className="text-2xl font-semibold">{series.metadata.symbol}</h2>
          <p className="muted text-sm">{first} to {last} · {series.bars.length.toLocaleString("en-US")} daily observations · USD</p>
        </div>
        <span className="badge" data-status="imported">Imported, not live</span>
        <dl className={styles.metadata}>
          <div><dt>Source as entered</dt><dd>{series.metadata.source}</dd></div>
          <div><dt>Price adjustment as entered</dt><dd>{adjustmentLabels[series.metadata.adjustment]}</dd></div>
          <div><dt>Last observation (as of)</dt><dd>{last}</dd></div>
          <div><dt>Imported into browser (UTC)</dt><dd><time dateTime={series.importedAt}>{series.importedAt}</time></dd></div>
          <div><dt>Close coverage in this file</dt><dd>{summary.closeCoverage} / {series.bars.length} rows</dd></div>
        </dl>
        <p className="muted text-sm">Source and adjustment are supplied by you, not independently verified. Trading-calendar completeness is unknown. {series.wasReordered ? "Out-of-order observations were sorted by date. " : ""}No missing price or volume has been filled.</p>
      </section>

      <section className={`panel ${styles.chartPanel}`} aria-labelledby="historical-chart-heading">
        <div className={styles.sectionHeading}>
          <div>
            <h2 id="historical-chart-heading" className="text-xl font-semibold">Historical close observations</h2>
            <p className="muted text-sm">USD, {adjustmentLabels[series.metadata.adjustment].toLowerCase()}</p>
          </div>
          <span className="badge" data-status="imported">{chart.points} reported closes</span>
        </div>
        {chart.points > 0 ? <>
          <div className={styles.chartScale}><span>High close <strong>{price(chart.max)}</strong></span><span>Low close <strong>{price(chart.min)}</strong></span></div>
          <div className={styles.chartArea}>
            <svg role="img" aria-label={`Line chart of ${series.metadata.symbol} reported USD closing prices from ${first} to ${last}. High close ${price(chart.max)}, low close ${price(chart.min)}. ${chart.points} known closes.`}
              viewBox="0 0 832 272" preserveAspectRatio="none">
              <g transform="translate(16 16)">
                {[0, 60, 120, 180, 240].map(y => <line key={y} x1="0" x2="800" y1={y} y2={y} stroke="var(--line)" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />)}
                <path d={chart.path} fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                {chart.dots.map(([x, y], index) => <circle key={index} cx={x} cy={y} r="4" fill="var(--accent)" />)}
              </g>
            </svg>
            <div className={styles.dateLabels}><time>{first}</time><time>{last}</time></div>
          </div>
          <p className="muted text-xs">The line connects reported observations at calendar-date intervals. Explicitly blank closes break the line. Dates absent from the file are not inferred.</p>
        </> : <p className={styles.empty}>No closing prices are available in these rows.</p>}
      </section>

      <section className={`panel ${styles.metricsPanel}`} aria-labelledby="historical-metrics-heading">
        <div className={styles.sectionHeading}>
          <div><h2 id="historical-metrics-heading" className="text-xl font-semibold">Observed price and technical summary</h2>
            <p className="muted text-sm">As of {last}. Each result uses the imported file and the stated price basis.</p></div>
        </div>
        <div className={styles.metricGrid}>
          <Metric label="Latest row close" metric={summary.latestClose} />
          <Metric label="Latest row volume" metric={summary.latestVolume} format={value => value === null ? "Unavailable" : countFormatter.format(value)} />
          <Metric label="File-span price return" metric={summary.fileReturn} format={percent} />
          <Metric label="SMA 20 observations" metric={summary.sma20} />
          <Metric label="SMA 50 observations" metric={summary.sma50} />
          <Metric label="SMA 200 observations" metric={summary.sma200} />
        </div>
        <p className="muted text-xs">Moving averages use the final consecutive file rows, not verified trading-day windows. Unadjusted or unknown price bases may contain discontinuities from splits. Historical results are not signals or predictions.</p>
      </section>

      <section className={`panel ${styles.tablePanel}`} aria-labelledby="history-observations-heading">
        <div className={styles.sectionHeading}>
          <div><h2 id="history-observations-heading" className="text-xl font-semibold">Reported observations</h2><p className="muted text-sm">Newest first · Blank fields remain unavailable</p></div>
          <div className={styles.pager} aria-label="Observation table pagination">
            <button type="button" className="control" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Newer</button>
            <span className="text-xs muted" role="status">Page {page + 1} of {pageCount}</span>
            <button type="button" className="control" disabled={page === pageCount - 1} onClick={() => setPage(value => value + 1)}>Older</button>
          </div>
        </div>
        <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Scrollable historical observations">
          <table className="data-table">
            <caption className="sr-only">Imported daily observations for {series.metadata.symbol}, {page + 1} of {pageCount} pages.</caption>
            <thead><tr><th scope="col">Date</th><th scope="col">Open (USD)</th><th scope="col">High (USD)</th><th scope="col">Low (USD)</th><th scope="col">Close (USD)</th><th scope="col">Volume</th></tr></thead>
            <tbody>{rows.map(bar => <tr key={bar.date}>
              <th scope="row"><time dateTime={bar.date}>{bar.date}</time></th>
              {([bar.open, bar.high, bar.low, bar.close] as const).map((value, index) => <td key={index} className={value === null ? "muted" : undefined}>{price(value)}</td>)}
              <td className={bar.volume === null ? "muted" : undefined}>{bar.volume === null ? "Unavailable" : countFormatter.format(bar.volume)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function HistoricalResearch() {
  const [symbol, setSymbol] = useState("");
  const [source, setSource] = useState("");
  const [adjustment, setAdjustment] = useState("");
  const [usd, setUsd] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [series, setSeries] = useState<HistorySeries | null>(null);
  const [importNumber, setImportNumber] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function handleImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!file) { setError("Choose a historical CSV file first."); return; }
    if (file.size > MAX_HISTORY_BYTES) { setError("CSV exceeds the 1 MiB file size limit."); return; }
    if (!usd) { setError("Confirm the file contains USD prices."); return; }
    setBusy(true);
    setError("");
    try {
      const imported = importHistoryCsv(await file.text(), {
        symbol, source, adjustment, currency: usd ? "USD" : "",
      });
      setSeries(imported);
      setImportNumber(value => value + 1);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not read the selected file.");
    } finally {
      setBusy(false);
    }
  }

  function clear() {
    setSeries(null);
    setError("");
    setFile(null);
    setSymbol("");
    setSource("");
    setAdjustment("");
    setUsd(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  return (
    <div className={styles.workspace}>
      <div className={styles.setup}>
        <section className={`panel ${styles.importPanel}`} aria-labelledby="history-import-heading">
          <h2 id="history-import-heading" className="text-xl font-semibold">Import your historical CSV</h2>
          <p className="muted text-sm">Choose an authorized export with one US stock, one daily observation per date, and USD prices.</p>
          <form onSubmit={handleImport} className={styles.importForm}>
            <fieldset disabled={busy} className={styles.fields}>
              <label className={styles.field}><span>Stock symbol</span><input className="control" value={symbol} onChange={event => setSymbol(event.target.value)} required maxLength={12} placeholder="EXEL" autoComplete="off" /></label>
              <label className={styles.field}><span>Data source</span><input className="control" value={source} onChange={event => setSource(event.target.value)} required maxLength={120} placeholder="Provider / authorized export" autoComplete="off" /></label>
              <label className={styles.field}><span>Price adjustment basis</span>
                <select className="control" value={adjustment} onChange={event => setAdjustment(event.target.value)} required>
                  <option value="">Choose from the source documentation</option>
                  <option value="split-adjusted">Split-adjusted, excluding dividend adjustments</option>
                  <option value="unadjusted">Raw / unadjusted</option>
                  <option value="unknown">Unknown or another adjustment basis</option>
                </select>
              </label>
              <label className={styles.check}><input type="checkbox" checked={usd} onChange={event => setUsd(event.target.checked)} required /><span>I confirm the price columns contain USD values.</span></label>
              <label className={styles.field}><span>CSV file</span><input ref={fileInput} className={styles.file} type="file" accept=".csv,text/csv" required onChange={event => setFile(event.target.files?.[0] ?? null)} /></label>
              <p className="muted text-xs">Maximum 1 MiB and 10,000 observations. Select split-adjusted only when the source confirms this basis.</p>
            </fieldset>
            {error && <p className={styles.error} role="alert">{error}{series ? " The previous imported dataset is unchanged." : ""}</p>}
            <div className={styles.formActions}>
              <button className="action" type="submit" disabled={busy}>{busy ? "Reading CSV…" : "Import locally"}</button>
              {series && <button className="control" type="button" onClick={clear} disabled={busy}>Clear imported data</button>}
            </div>
          </form>
          <p className={styles.privacy}>The selected file and metadata are read in this tab. They are never uploaded, written to browser storage, or sent to a provider. Use Clear imported data to discard the file and results. A full page reload clears them as well.</p>
        </section>

        <aside className={`panel ${styles.guide}`} aria-label="Historical import guide">
          <h2 className="text-lg font-semibold">CSV format</h2>
          <div className={styles.example}><code>date,open,high,low,close,volume,symbol</code></div>
          <ul className={styles.requirements}>
            <li>Required headers: <code>date</code> and <code>close</code>. Headers are case-insensitive; <code>time</code> may contain ISO dates.</li>
            <li>Dates must be <code>YYYY-MM-DD</code>. Duplicate dates and invalid rows are rejected; unsorted rows are put in date order.</li>
            <li>Open, high, low and volume are optional. Use plain numbers without separators. Leave unavailable values blank rather than substituting zero.</li>
            <li>The optional <code>symbol</code> or <code>ticker</code> column must match your selected symbol on every row.</li>
            <li>Import completed daily observations only. Choose Unknown if the adjustment method is uncertain; split-adjusted return will be unavailable.</li>
          </ul>

          <details className={styles.provider}>
            <summary>Optional: download Alpaca IEX history</summary>
            <p className="muted text-xs">Requires the app&apos;s server-side Alpaca market-data configuration. This bounded download requests one stock, completed market days only, up to 1,096 calendar days. IEX represents one exchange; sessions may be absent. The export contains USD split-adjusted price and volume, without dividends. It is not a consolidated market series.</p>
            <form className={styles.downloadForm} action="/api/market/history" method="get" target="_blank" rel="noopener noreferrer">
              <label className={styles.field}><span>Stock symbol</span><input className="control" name="symbol" required maxLength={12} placeholder="EXEL" autoComplete="off" /></label>
              <label className={styles.field}><span>Start date</span><input className="control" name="start" type="date" required /></label>
              <label className={styles.field}><span>End date (inclusive)</span><input className="control" name="end" type="date" required /></label>
              <button className="control font-semibold" type="submit">Download provider CSV</button>
            </form>
            <p className="muted text-xs">If you download this export, enter Alpaca IEX as its source, confirm USD, and select Split-adjusted when importing it above. The download opens in a separate tab; the selected import file is never sent to the server.</p>
          </details>
        </aside>
      </div>
      <p className="sr-only" role="status">{series ? `Imported ${series.bars.length} historical observations for ${series.metadata.symbol}.` : "No historical data imported."}</p>
      {series ? <HistoryResults key={importNumber} series={series} /> : (
        <section className={`panel ${styles.emptyState}`} aria-label="No imported series">
          <div className={styles.emptyIcon} aria-hidden="true">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18M6 15l4-5 3 3 5-7" /><path d="M14 6h4v4" /></svg>
          </div>
          <h2 className="text-lg font-semibold">Historical prices unavailable</h2>
          <p className="muted text-sm">Import a documented CSV to reveal real historical observations, price coverage and technical summaries. No sample prices are displayed.</p>
        </section>
      )}
    </div>
  );
}
