"use client";
import { recordReportNotice } from "@/lib/notification-preferences";

import Link from "next/link";
import { AutomaticDailyReport } from "./automatic-daily-report";
import { useEffect, useRef, useState } from "react";
import { buildResearchDigest, digestSymbols, type DigestProfiles, type ResearchDigest } from "@/lib/research-digest";
import { usd } from "@/lib/data/format";
import { PwaControls, notifyReportReady } from "./pwa-controls";
import { SourceBadge } from "./source-badge";
import styles from "./research-reports.module.css";

const timestamp = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });
function displayTime(value: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? timestamp.format(new Date(value)) + " UTC" : "Unavailable";
}

async function readSource(url: string, signal: AbortSignal): Promise<unknown> {
  try {
    const response = await fetch(url, { cache: "no-store", signal });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export function ResearchReports({ profiles }: { profiles: DigestProfiles }) {
  const symbols = digestSymbols(profiles);
  const [issuer, setIssuer] = useState(symbols[0] ?? "");
  const [report, setReport] = useState<ResearchDigest | null>(null);
  const [working, setWorking] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  async function generate() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setWorking(true);
    setReport(null);
    const timeout = window.setTimeout(() => controller.abort(), 25_000);
    try {
      const selected = symbols.includes(issuer) ? issuer : null;
      const [market, sec] = await Promise.all([
        symbols.length ? readSource("/api/market/quotes?symbols=" + encodeURIComponent(symbols.join(",")), controller.signal) : null,
        selected ? readSource("/api/sec/" + encodeURIComponent(selected), controller.signal) : null,
      ]);
      if (request.current !== controller) return;
      const digest = buildResearchDigest({ profiles, issuer: selected, generatedAt: new Date().toISOString(), market, sec });
      setReport(digest);
      recordReportNotice(digest);
      void notifyReportReady();
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setWorking(false);
      }
    }
  }

  return (
    <div className={styles.page}>
      <header className="radar-page-heading">
        <div>
          <p className="eyebrow">Research workspace / Evidence</p>
          <h1 className="mt-2">Research reports</h1>
          <p className="muted mt-2">Generate a dated, source-aware research digest on demand. Review observations, filings and missing coverage without inferring trade signals.</p>
        </div>
        <Link href="/data-coverage" className="control">Source coverage ↗</Link>
      </header>

      <div className="studio-grid" data-layout="main-aside">
        <AutomaticDailyReport />
        <aside className="studio-stack">
          <section className="panel studio-card"><h2 className="font-semibold">Session report archive</h2><p className="studio-callout">The latest saved session is displayed when available. Archive history is not inferred when the store is unavailable.</p><Link href="/nightly" className="studio-link">Open nightly review →</Link><p className="studio-meta">Private paper reviews require a locally imported, validated report.</p></section>
          <section className="panel studio-card"><h2 className="font-semibold">Score validation</h2><p className="muted text-sm">Inspect the prospective score diagnostics and walk-forward checks before treating a research score as useful evidence.</p><Link href="/strategy-lab" className="studio-link">Open strategy lab →</Link></section>
        </aside>
      </div>

      <section className={styles.generator + " panel"} aria-labelledby="report-generator">
        <div>
          <div className={styles.headingRow}>
            <p className="eyebrow">On-demand research</p>
            <SourceBadge status={profiles.status} source={profiles.source} />
          </div>
          <h2 id="report-generator">Generate a research digest</h2>
          <p className="muted">Check the latest eligible IEX trades for up to 30 public research profiles and, if selected, recent periodic SEC filings for one company.</p>
          <p className={styles.limit}>Only the public research universe and the selected issuer are queried. No private watchlist or research notes leave your browser.</p>
        </div>
        <div className={styles.generatorControls}>
          <label htmlFor="report-issuer">SEC filing spotlight</label>
          <select className="control" id="report-issuer" value={issuer} onChange={event => setIssuer(event.target.value)} disabled={working}>
            <option value="">Skip filing lookup</option>
            {symbols.map(symbol => <option key={symbol} value={symbol}>{symbol} · {profiles.data?.find(profile => profile.symbol === symbol)?.name ?? symbol}</option>)}
          </select>
          <button className="action" type="button" onClick={generate} disabled={working}>{working ? "Checking sources…" : report ? "Refresh report" : "Generate report"} <span aria-hidden="true">↻</span></button>
        </div>
      </section>

      <section className={styles.stats} aria-label="Report coverage summary">
        <div className={styles.stat + " panel"}>
          <p className={styles.statLabel}>Research profiles</p>
          <p className={styles.statValue}>{profiles.data?.length ?? 0}</p>
          <p className="muted">{profiles.source} <SourceBadge status={profiles.status} source={profiles.source} /></p>
        </div>
        <div className={styles.stat + " panel"}>
          <p className={styles.statLabel}>Quote observations</p>
          <p className={styles.statValue}>{report ? report.market.covered : "—"} <span>/ {symbols.length}</span></p>
          <p className="muted">{working ? "Checking Alpaca IEX" : report ? report.market.covered ? report.market.stale + " older than 24 hours" : "Unavailable" : "Not checked"}</p>
        </div>
        <div className={styles.stat + " panel"}>
          <p className={styles.statLabel}>Reported filings</p>
          <p className={styles.statValue}>{report ? report.filings.rows.length : "—"}</p>
          <p className="muted">{working ? "Checking selected issuer" : report ? report.filings.issuer ? report.filings.issuer + " · " + (report.filings.rows.length ? "SEC EDGAR" : "Unavailable") : "Not requested" : "Not checked"}</p>
        </div>
      </section>

      <div aria-live="polite" role="status">
        {working ? <p className={styles.notice + " panel"}>Checking configured sources. Missing or failed responses remain unavailable.</p> :
          report ? <p className={styles.reportStamp}>Report generated <time dateTime={report.generatedAt}>{displayTime(report.generatedAt)}</time>. This is a point-in-time report, not a live feed.</p> :
            <p className={styles.notice + " panel"}>No report generated yet. Select Generate report to make a bounded, manual source check.</p>}
      </div>

      {report && (
        <div className={styles.reportGrid}>
          <section className={styles.evidence + " panel"} aria-labelledby="quote-evidence">
            <div className={styles.evidenceHeading}>
              <div><p className="eyebrow">USD / Single-exchange feed</p><h2 id="quote-evidence">Price evidence</h2></div>
              <SourceBadge status={report.market.status} source={report.market.source} />
            </div>
            <p className="muted">Source: {report.market.source}. Retrieval: {displayTime(report.market.retrievedAt)}. These are latest eligible IEX trades, not consolidated US market quotes.</p>
            {report.market.covered === 0 && <p className={styles.missing}>No valid quote observations returned. Prices and returns remain unavailable.</p>}
            <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Dated quote observations">
              <table className="data-table">
                <thead><tr><th scope="col">Ticker</th><th scope="col">USD trade</th><th scope="col">Trade timestamp (UTC)</th><th scope="col">Evidence status</th></tr></thead>
                <tbody>
                  {report.market.rows.map(row => <tr key={row.symbol}>
                    <th scope="row"><Link href={"/stocks/" + row.symbol} className={styles.symbolLink}>{row.symbol}</Link></th>
                    <td className="tabular-nums">{usd(row.price)}</td>
                    <td>{row.asOf ? <time dateTime={row.asOf}>{displayTime(row.asOf)}</time> : "Unavailable"}</td>
                    <td>{row.status === "ok" ? <span className="badge" data-status="ok">Observed</span> : <SourceBadge status={row.status} source={report.market.source} asOf={row.asOf} />}</td>
                  </tr>)}
                  {!report.market.rows.length && <tr><td colSpan={4}>No eligible public profiles to check.</td></tr>}
                </tbody>
              </table>
            </div>
            <p className={styles.foot}>Observations older than 24 hours at report generation are marked Stale. This threshold is a research freshness convention, not an inference about exchange session status or market movement.</p>
          </section>

          <section className={styles.evidence + " panel"} aria-labelledby="filing-evidence">
            <div className={styles.evidenceHeading}>
              <div><p className="eyebrow">Primary issuer source</p><h2 id="filing-evidence">SEC filing spotlight</h2></div>
              {report.filings.issuer ? <SourceBadge status={report.filings.status} source={report.filings.source} /> : <span className="badge">Not requested</span>}
            </div>
            {report.filings.issuer ? <>
              <Link className={styles.issuer} href={"/stocks/" + report.filings.issuer}>{report.filings.issuer} profile ↗</Link>
              <p className="muted">Source: {report.filings.source}. Retrieved: {displayTime(report.filings.retrievedAt)}.</p>
              {report.filings.rows.length ? <ul className={styles.filings}>
                {report.filings.rows.map(filing => <li key={filing.accession}>
                  <div><span className="badge">{filing.form}</span><p className={styles.filingDate}>Filed {filing.filed}</p></div>
                  <p className="muted text-xs">Period ended {filing.reportDate ?? "not provided"}</p>
                  <a className={styles.symbolLink} href={filing.url} target="_blank" rel="noopener noreferrer">Official filing ↗</a>
                </li>)}
              </ul> : <p className={styles.missing}>No valid periodic filings returned by the configured source. Filing history is unavailable for this report.</p>}
            </> : <p className="muted">Filing lookup was skipped. Select a company to include this source in the next report.</p>}
            <p className={styles.foot}>SEC filings are published accounting evidence, not market prices or independently verified future catalysts.</p>
          </section>
        </div>
      )}

      <PwaControls />
      <p className={styles.footer}>Reports do not run in the background, send messages automatically or place orders. Refreshes require internet access. The workspace does not store report data in an offline cache.</p>
    </div>
  );
}
