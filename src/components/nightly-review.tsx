"use client";

import { useMemo, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { AutomaticDailyReport } from "./automatic-daily-report";
import {
  nightlyReportEvent, nightlyReportMaxBytes, nightlyReportStorageKey, parseNightlyReport,
  readNightlyReport, saveNightlyReport, type NightlyReport,
} from "@/lib/nightly-report";
import { SourceBadge } from "./source-badge";
import styles from "./nightly-review.module.css";

const pendingSnapshot = Symbol("pending");
const blockedSnapshot = Symbol("blocked");
type Snapshot = string | null | typeof pendingSnapshot | typeof blockedSnapshot;
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(nightlyReportEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(nightlyReportEvent, listener);
  };
}
function getSnapshot(): Snapshot {
  try { return window.localStorage.getItem(nightlyReportStorageKey); }
  catch { return blockedSnapshot; }
}
const getServerSnapshot = (): Snapshot => pendingSnapshot;
const utc = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });
const ny = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const cents = (amount: number) => usd.format(amount / 100);
const timestamp = (value: string | null) => value ? utc.format(new Date(value)) + " UTC" : "Unavailable";
const percent = (value: string | undefined) => value === undefined ? "Unavailable" : Number(value).toFixed(2) + "%";

const stateLabels = {
  complete: "Review inputs complete",
  partial: "Partial review",
  missed: "Missed / incomplete session review",
  failed: "Review failed validation",
  skipped: "Closed session · skipped",
  not_due: "Session not yet closed",
} as const;
const sourceLabels = {
  supplied_unverified: "Supplied · unverified",
  missing: "Unavailable",
  invalid: "Invalid input",
  not_checked: "Not checked",
} as const;

type Evidence = NightlyReport["calendar"] | NightlyReport["benchmark"] | NightlyReport["paper"] | NightlyReport["strategy"];

function EvidenceCard({ label, evidence, children }: { label: string; evidence: Evidence; children?: ReactNode }) {
  return (
    <article className={styles.evidenceCard}>
      <div className={styles.cardHead}>
        <h3>{label}</h3>
        <span className={styles.sourceState} data-status={evidence.status}>{sourceLabels[evidence.status]}</span>
      </div>
      <p className={styles.sourceReason}>{evidence.reason}</p>
      {evidence.status === "supplied_unverified" && (
        <>
          <p className={styles.sourceMeta}><strong>Source:</strong> {evidence.source}</p>
          <p className={styles.sourceMeta}><strong>Retrieved:</strong> <time dateTime={evidence.retrieved_at}>{timestamp(evidence.retrieved_at)}</time></p>
          {children}
        </>
      )}
    </article>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return <div className={styles.detail}><dt>{label}</dt><dd>{children}</dd></div>;
}

export function NightlyReview() {
  const snapshot = useSyncExternalStore<Snapshot>(subscribe, getSnapshot, getServerSnapshot);
  const read = useMemo(() => {
    if (snapshot === pendingSnapshot) return { status: "loading" as const };
    if (snapshot === blockedSnapshot) return { status: "unavailable" as const };
    return readNightlyReport({ getItem: () => snapshot, setItem: () => {} });
  }, [snapshot]);
  const report = read.status === "ready" ? read.report : null;
  const [file, setFile] = useState<File | null>(null);
  const [attested, setAttested] = useState(false);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; message: string } | null>(null);
  const [visibleFills, setVisibleFills] = useState(12);

  async function importReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !attested || working) return;
    setWorking(true);
    setNotice(null);
    try {
      if (file.size < 1 || file.size > nightlyReportMaxBytes) throw Error("Select a JSON report no larger than 1.5 MB.");
      const imported = parseNightlyReport(JSON.parse(await file.text()));
      if (!imported) throw Error("This file does not match the versioned nightly review format, dates or evidence checks.");
      if (!saveNightlyReport(imported)) throw Error("Browser storage could not save the validated report.");
      window.dispatchEvent(new Event(nightlyReportEvent));
      setVisibleFills(12);
      setNotice({ error: false, message: "Local review imported. Its supplied evidence is not independently authenticated." });
    } catch (error) {
      setNotice({ error: true, message: error instanceof SyntaxError ? "The file is not valid JSON." : error instanceof Error ? error.message : "Report import failed." });
    } finally { setWorking(false); }
  }

  return (
    <div className={styles.page}>
      <header className="radar-page-heading">
        <div>
          <p className="eyebrow">Post-session / Research operations</p>
          <h1 className="mt-2">Nightly review</h1>
          <p className="muted mt-2">Review dated session evidence, paper activity and strategy diagnostics after the US exchange close. No signals execute here.</p>
        </div>
        <span className="badge">Public research + private paper review</span>
      </header>

      <AutomaticDailyReport autoGenerate={false} />

      <section className={styles.generator + " panel"} aria-labelledby="nightly-import">
        <div>
          <p className="eyebrow">Offline review</p>
          <h2 id="nightly-import">Import a session review</h2>
          <p className="muted">Generate the JSON locally with <code>python -m quant.nightly</code> and a user-authorized NYSE calendar, optional close-to-close evidence and walk-forward report. Import only the file you intend to review.</p>
          <p className={styles.gate}><strong>Private paper review remains local.</strong> The public session report above does not read your private ledger or schedule this offline workflow. No private review is inferred from weekdays.</p>
        </div>
        <form onSubmit={importReport} className={styles.importForm}>
          <label className={styles.fileLabel}>Nightly review JSON<input type="file" accept=".json,application/json" onChange={event => { setFile(event.target.files?.[0] ?? null); setNotice(null); }} disabled={working} required /></label>
          <label className={styles.checkLabel}><input type="checkbox" checked={attested} onChange={event => setAttested(event.target.checked)} disabled={working} /><span>I am authorized to use this file and all evidence in it.</span></label>
          <button className="action" type="submit" disabled={!file || !attested || working}>{working ? "Validating…" : report ? "Replace displayed local report" : "Import local report"}</button>
          <p className="muted text-xs">Report stays in this browser. No uploads or real order approvals. Imported evidence remains unverified.</p>
        </form>
      </section>
      {notice && <p className={styles.notice} data-error={notice.error} role={notice.error ? "alert" : "status"}>{notice.message}</p>}

      {!report && (
        <section className={styles.empty + " panel"} aria-labelledby="no-review">
          <div className={styles.emptyIcon} aria-hidden="true">◷</div>
          <div>
            <p className="eyebrow">No evidence yet</p>
            <h2 id="no-review">{read.status === "loading" ? "Checking local review" : "Review unavailable"}</h2>
            <p className="muted">{read.status === "invalid" ? "The stored report failed validation. Import a valid local report to replace it." : read.status === "unavailable" ? "Browser storage is unavailable; the report cannot be restored." : read.status === "loading" ? "Loading this browser’s local review status." : "Import an authorized dated report. Missing files do not mean there were no fills, no market movement or a successful nightly run."}</p>
          </div>
        </section>
      )}

      {report && (
        <>
          <section className={styles.reportHead + " panel"} aria-labelledby="review-status">
            <div>
              <p className="eyebrow">NYSE session · America/New_York</p>
              <h2 id="review-status">{report.session}</h2>
              <p>Reviewed <time dateTime={report.reviewed_at}>{timestamp(report.reviewed_at)}</time></p>
              <p className="muted text-xs">Report identity {report.report_id.slice(0, 16)}… · Local import, not a scheduler confirmation</p>
            </div>
            <div className={styles.statusBlock}>
              <span className={styles.reportState} data-state={report.state}>{stateLabels[report.state]}</span>
              <p className="muted">{report.timing === "late" ? "Late: reviewed after the session’s New York date." : report.timing === "on_time" ? "Reviewed after supplied close, before local midnight." : report.state === "skipped" ? "Supplied calendar reports no trading session." : report.state === "not_due" ? "Review was requested before the supplied session close." : "Calendar evidence unavailable or invalid."}</p>
            </div>
          </section>

          <section aria-labelledby="comparison-heading" className={styles.comparisonCard + " panel"}>
            <div className={styles.sectionHeading}><div><p className="eyebrow">Aligned observations only</p><h2 id="comparison-heading">Session comparison</h2></div><SourceBadge status={report.comparison ? "imported" : "unavailable"} source="Hypothetical paper equity and user-supplied benchmark closes" /></div>
            {report.comparison ? (
              <>
                <dl className={styles.stats}>
                  <div><dt>Hypothetical paper return</dt><dd>{percent(report.comparison.paper_return_percent)}</dd><small>Net of stated fees</small></div>
                  <div><dt>Benchmark price return</dt><dd>{percent(report.comparison.benchmark_return_percent)}</dd><small>Split-adjusted, excludes dividends</small></div>
                  <div><dt>Difference</dt><dd>{Number(report.comparison.difference_percentage_points).toFixed(2)} pp</dd><small>Not risk-matched performance</small></div>
                </dl>
                <p className="muted text-xs">{report.comparison.basis} This is a single-session comparison, not evidence that a strategy is profitable.</p>
              </>
            ) : <p className={styles.unavailable}>Unavailable. Both the hypothetical net-of-fees equity and benchmark prices must match the prior and current supplied session closes; missing or invalid values do not become zero.</p>}
          </section>

          <section aria-labelledby="review-evidence">
            <div className={styles.sectionHeading}><div><p className="eyebrow">Evidence and validation</p><h2 id="review-evidence">Source coverage</h2></div><Link href="/data-coverage" className="control">Coverage matrix ↗</Link></div>
            <div className={styles.evidenceGrid}>
              <EvidenceCard label="Exchange calendar" evidence={report.calendar}>
                {report.calendar.status === "supplied_unverified" && (
                  <dl className={styles.details}>
                    <Detail label="Coverage">{report.calendar.coverage_start} to {report.calendar.coverage_end}</Detail>
                    <Detail label="Status">{report.calendar.session_status === "closed" ? report.calendar.closed_reason : "Open according to imported calendar"}</Detail>
                    <Detail label="Open (New York)">{report.calendar.open_at ? ny.format(new Date(report.calendar.open_at)) : "Unavailable"}</Detail>
                    <Detail label="Close (New York)">{report.calendar.close_at ? ny.format(new Date(report.calendar.close_at)) : "Unavailable"}</Detail>
                    <Detail label="Prior close (UTC)">{timestamp(report.calendar.previous_close_at)}</Detail>
                  </dl>
                )}
              </EvidenceCard>
              <EvidenceCard label="Benchmark" evidence={report.benchmark}>
                {report.benchmark.status === "supplied_unverified" && <dl className={styles.details}>
                  <Detail label="Ticker / method">{report.benchmark.symbol} · USD split-adjusted closes</Detail>
                  <Detail label="Previous close">{usd.format(Number(report.benchmark.previous_close))} · {timestamp(report.benchmark.previous_as_of)}</Detail>
                  <Detail label="Session close">{usd.format(Number(report.benchmark.session_close))} · {timestamp(report.benchmark.session_as_of)}</Detail>
                </dl>}
              </EvidenceCard>
              <EvidenceCard label="Paper ledger" evidence={report.paper}>
                {report.paper.status === "supplied_unverified" && <dl className={styles.details}>
                  <Detail label="Opening equity">{cents(report.paper.opening_equity_cents)} · {timestamp(report.paper.opening_as_of)}</Detail>
                  <Detail label="Closing equity">{cents(report.paper.closing_equity_cents)} · {timestamp(report.paper.closing_as_of)}</Detail>
                  <Detail label="Supplied fills">{report.paper.fill_count} · {cents(report.paper.gross_cents)} gross</Detail>
                  <Detail label="Stated fees">{cents(report.paper.fees_cents)} · no external cash flows stated</Detail>
                </dl>}
              </EvidenceCard>
              <EvidenceCard label="Walk-forward rerun" evidence={report.strategy}>
                {report.strategy.status === "supplied_unverified" && <>
                  <dl className={styles.details}>
                    <Detail label="Asset / benchmark">{report.strategy.asset} / {report.strategy.benchmark}</Detail>
                    <Detail label="Input cutoff">{report.strategy.as_of}</Detail>
                    <Detail label="Completed folds">{report.strategy.fold_count}</Detail>
                    <Detail label="Mechanical check">{report.strategy.mechanical_pass ? "Passed diagnostic only" : "Rejected"}</Detail>
                    <Detail label="Research qualification">No · imported evidence unverified</Detail>
                  </dl>
                  {report.strategy.rejection_reasons.length > 0 && <ul className={styles.reasons}>{report.strategy.rejection_reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul>}
                </>}
                <Link href="/strategy-lab" className={styles.textLink}>Open strategy lab ↗</Link>
              </EvidenceCard>
            </div>
          </section>

          <section className="panel" aria-labelledby="nightly-fills">
            <div className={styles.fillHead}><div><p className="eyebrow">User-supplied simulation records</p><h2 id="nightly-fills">Paper fill review</h2></div><SourceBadge status={report.paper.status === "supplied_unverified" ? "imported" : "unavailable"} source="Local hypothetical ledger evidence" /></div>
            {report.paper.status === "supplied_unverified" ? report.paper.fills.length ? (
              <>
                <div role="region" aria-label="Supplied paper fill records" tabIndex={0} className={styles.tableWrap}>
                  <table className="data-table"><thead><tr>{["Ticker", "Simulated side", "Whole shares", "Hypothetical price", "Fee", "Timestamp (UTC)"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
                    <tbody>{report.paper.fills.slice(0, visibleFills).map((fill, i) => <tr key={i}><th scope="row">{fill.symbol}</th><td>{fill.side}</td><td>{fill.quantity}</td><td>{cents(fill.price_cents)}</td><td>{cents(fill.fee_cents)}</td><td><time dateTime={fill.at}>{timestamp(fill.at)}</time></td></tr>)}</tbody>
                  </table>
                </div>
                {report.paper.fills.length > visibleFills && <button type="button" className={styles.more + " control"} onClick={() => setVisibleFills(count => count + 25)}>Show more supplied fills</button>}
              </>
            ) : <p className={styles.unavailable}>The imported paper evidence explicitly lists no fills. Completeness is not independently verified.</p> : <p className={styles.unavailable}>Paper fill evidence unavailable. Absence of a file does not establish that no hypothetical fills occurred.</p>}
          </section>

          <section className={styles.audit + " panel"} aria-labelledby="nightly-audit">
            <p className="eyebrow">Reproducibility</p><h2 id="nightly-audit">Review identity</h2>
            <p className="muted">Content fingerprints are generated by the offline CLI. Browser import checks structure and internal consistency, not authenticity of the supplied files.</p>
            <dl className={styles.details}>
              <Detail label="Report ID">{report.report_id}</Detail>
              <Detail label="Calendar input SHA-256">{report.inputs.calendar_sha256 ?? "Unavailable"}</Detail>
              <Detail label="Evidence input SHA-256">{report.inputs.evidence_sha256 ?? "Unavailable"}</Detail>
              <Detail label="Strategy input SHA-256">{report.inputs.strategy_sha256 ?? "Unavailable"}</Detail>
            </dl>
            <p>No automatic changes to strategies or simulated orders. Market regime requires separately dated complete OHLCV evidence; it is not inferred from benchmark close comparisons.</p>
            <div className={styles.auditLinks}><Link href="/history" className="control">Historical research ↗</Link><Link href="/portfolio" className="control">Paper portfolio ↗</Link></div>
          </section>
        </>
      )}
    </div>
  );
}
