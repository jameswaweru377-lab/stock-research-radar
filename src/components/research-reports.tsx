"use client";
import { recordReportNotice } from "@/lib/notification-preferences";

import Link from "next/link";
import { AutomaticDailyReport } from "./automatic-daily-report";
import { useEffect, useRef, useState } from "react";
import { buildResearchDigest, digestSymbols, reportSymbols, type DigestFigure, type DigestProfiles, type ResearchDigest } from "@/lib/research-digest";
import { normalizeSymbol } from "@/lib/data/symbol";
import { usd } from "@/lib/data/format";
import { PwaControls, notifyReportReady } from "./pwa-controls";
import { SourceBadge } from "./source-badge";
import type { BusinessKind } from "../lib/business-color";
import { art } from "./page-cover";
import styles from "./research-reports.module.css";

const timestamp = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });
function displayTime(value: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? timestamp.format(new Date(value)) + " UTC" : "Unavailable";
}

const compactUsd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });
function figureValue(figure: DigestFigure) {
  if (figure.unit === "USD") return compactUsd.format(figure.value);
  if (figure.unit === "USD/shares") return usd(figure.value) + " a share";
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(figure.value) + " " + figure.unit;
}
function figurePeriod(figure: DigestFigure) {
  return (figure.start ? figure.start + " to " : "At ") + figure.end + " · " + figure.form + " filed " + figure.filed;
}
function priceNote(source: string) {
  if (source === "Alpaca IEX") return "These are the latest IEX trades, one exchange only, not consolidated US prices.";
  if (source === "Alpaca consolidated delayed SIP") return "Outside the regular session these are consolidated prices delayed by up to 15 minutes.";
  if (source === "Alpaca overnight indicative feed") return "Overnight these are indicative bid and ask midpoints, not trades you could have filled.";
  if (source === "Alpaca mixed market-data feeds") return "Each price comes from the feed that had it: IEX in the session, delayed consolidated or overnight prices outside it.";
  return "No price source answered.";
}

async function readSource(url: string, signal: AbortSignal): Promise<unknown> {
  try {
    const response = await fetch(url, { cache: "no-store", signal });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

function Cover({ kind, art: name, href, title, note, wide }: { kind: BusinessKind; art: keyof typeof art; href: string; title: string; note: string; wide?: boolean }) {
  return <Link href={href} prefetch={false} className={styles.cover} data-kind={kind} data-wide={wide || undefined}><span><strong>{title}</strong><small>{note}</small></span><svg viewBox="0 0 300 240" preserveAspectRatio={wide ? "xMaxYMax meet" : "xMidYMax meet"} aria-hidden="true">{art[name]}</svg></Link>;
}

export function ResearchReports({ profiles }: { profiles: DigestProfiles }) {
  const symbols = digestSymbols(profiles);
  const [issuer, setIssuer] = useState(symbols[0] ?? "");
  const picked = issuer.trim() ? normalizeSymbol(issuer) : null;
  const issuerWasFocused = useRef(false);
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
      const selected = picked;
      const batch = reportSymbols(profiles, selected);
      const [market, sec] = await Promise.all([
        batch.length ? readSource("/api/market/quotes?symbols=" + encodeURIComponent(batch.join(",")), controller.signal) : null,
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
    <div className="d-stack">
      <div className="d-col" style={{ gap: 28 }}>
        <header className="d-between" style={{ alignItems: "center" }}><div className="d-col" style={{ gap: 10 }}><h1 className="d-h1">Something to read</h1><p className="d-lede">Written from SEC filings, news and price history, with every gap shown.</p></div>
          <nav className="d-tabs" aria-label="Kind of report"><a href="#latest-session">Latest session</a><a href="#report-generator">One company</a><Link href="/methodology">How we test</Link></nav></header>
        <div className={styles.covers}>
          <Cover kind="tech" art="map" href="/nightly" wide title="Last night’s review: what changed and what it means" note="A private review after each New York session"/>
          <Cover kind="energy" art="arch" href="/market-regime" title="Is the market calm or stormy?" note="How it has behaved before"/>
          <Cover kind="money" art="stair" href="/track-record" title="Does our score work? Every result so far" note="Good months and bad ones"/>
          <Cover kind="health" art="pill" href="/developments" title="News that could matter to a company" note="Checked against the source"/>
          <Cover kind="media" art="wave" href="/paper-results" title="Your practice picks, and what came after" note="No real money"/>
        </div>
      </div>
      <div id="latest-session"><AutomaticDailyReport/></div>
      <section className={styles.generator + " d-block"} data-kind="shop" aria-labelledby="report-generator">
        <div><h2 id="report-generator" className="d-h2">Want a fresh report on a company?</h2><p>Type any US-listed ticker, or pick one from the starter list. We check its latest price, its SEC filings and headline figures, and prices for the starter list beside it. Your watchlist and notes never leave this browser.</p></div>
        <div className={styles.generatorControls}><label className="d-field" htmlFor="report-issuer">Ticker<input id="report-issuer" list="report-starter" value={issuer} onChange={event => setIssuer(event.target.value.toUpperCase())} onFocus={event => event.currentTarget.select()} onPointerDown={event => { issuerWasFocused.current = document.activeElement === event.currentTarget; }} onClick={event => { if (!issuerWasFocused.current) event.currentTarget.setSelectionRange(0, event.currentTarget.value.length); issuerWasFocused.current = true; }} onKeyDown={event => { if (event.key === "Enter" && (picked || !issuer.trim())) void generate(); }} disabled={working} placeholder="e.g. SNDK" autoComplete="off" spellCheck={false} maxLength={10} aria-invalid={issuer.trim() !== "" && !picked} aria-describedby="report-issuer-hint"/><datalist id="report-starter">{symbols.map(symbol => <option key={symbol} value={symbol}>{profiles.data?.find(profile => profile.symbol === symbol)?.name ?? symbol}</option>)}</datalist><small id="report-issuer-hint" className="muted">{issuer.trim() && !picked ? "That isn't a valid ticker." : "Leave it empty for prices only."}</small></label>
          <button className="d-btn" type="button" onClick={generate} disabled={working || (issuer.trim() !== "" && !picked)}>{working ? "Checking sources…" : report ? "Write it again" : "Write the report"}</button></div>
      </section>

      {(working || report) && <section className={styles.stats} aria-label="Report coverage summary">
        <div className={styles.stat + " panel"}>
          <p className={styles.statLabel}>Companies priced</p>
          <p className={styles.statValue}>{report ? report.market.requested : picked ? reportSymbols(profiles, picked).length : symbols.length}</p>
          <p className="muted">{picked ? picked + " plus the starter list" : "The starter list"}</p>
        </div>
        <div className={styles.stat + " panel"}>
          <p className={styles.statLabel}>Quote observations</p>
          <p className={styles.statValue}>{report ? report.market.covered : "—"} <span>/ {symbols.length}</span></p>
          <p className="muted">{working ? "Checking Alpaca" : report ? report.market.covered ? report.market.source + (report.market.stale ? " · " + report.market.stale + " older than 24 hours" : "") : "Unavailable" : "Not checked"}</p>
        </div>
        <div className={styles.stat + " panel"}>
          <p className={styles.statLabel}>Reported filings</p>
          <p className={styles.statValue}>{report ? report.filings.rows.length : "—"}</p>
          <p className="muted">{working ? "Checking selected issuer" : report ? report.filings.issuer ? report.filings.issuer + " · " + (report.filings.rows.length ? "SEC EDGAR" : "Unavailable") : "Not requested" : "Not checked"}</p>
        </div>
      </section>}

      <div aria-live="polite" role="status">
        {working ? <p className={styles.notice + " panel"}>Checking configured sources. Missing or failed responses remain unavailable.</p> :
          report ? <p className={styles.reportStamp}>Report generated <time dateTime={report.generatedAt}>{displayTime(report.generatedAt)}</time>. This is a point-in-time report, not a live feed.</p> :
            null}
      </div>

      {report && (
        <div className={styles.reportGrid}>
          <section className={styles.evidence + " panel"} aria-labelledby="quote-evidence">
            <div className={styles.evidenceHeading}>
              <div><h2 id="quote-evidence">Price evidence</h2></div>
              <SourceBadge status={report.market.status} source={report.market.source} />
            </div>
            <p className="muted">Source: {report.market.source}. Retrieval: {displayTime(report.market.retrievedAt)}. {priceNote(report.market.source)}</p>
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
              <div><h2 id="filing-evidence">SEC filing spotlight</h2></div>
              {report.filings.issuer ? <SourceBadge status={report.filings.status} source={report.filings.source} /> : <span className="badge">Not requested</span>}
            </div>
            {report.filings.issuer ? <>
              <Link className={styles.issuer} href={"/stocks/" + report.filings.issuer}>{report.filings.company ? report.filings.company + " (" + report.filings.issuer + ")" : report.filings.issuer} profile ↗</Link>
              <p className="muted">Source: {report.filings.source}. Retrieved: {displayTime(report.filings.retrievedAt)}.</p>
              {report.filings.reason && <p className={styles.missing}>SEC data couldn&apos;t be read: {report.filings.reason}</p>}
              {report.filings.figures.length > 0 && <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Latest reported figures">
                <table className="data-table">
                  <thead><tr><th scope="col">Latest reported</th><th scope="col">Value</th><th scope="col">Period and filing</th></tr></thead>
                  <tbody>{report.filings.figures.map(figure => <tr key={figure.metric}><th scope="row">{figure.label}</th><td className="tabular-nums">{figureValue(figure)}</td><td><a className={styles.symbolLink} href={figure.url} target="_blank" rel="noopener noreferrer">{figurePeriod(figure)}</a></td></tr>)}</tbody>
                </table>
              </div>}
              {report.filings.ratios.length > 0 && <p className="muted">{report.filings.ratios.map(ratio => ratio.label + " " + (ratio.unit === "percent" ? ratio.value.toFixed(1) + "%" : ratio.value.toFixed(2) + "x") + " (to " + ratio.periodEnd + ")").join(" · ")}</p>}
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
