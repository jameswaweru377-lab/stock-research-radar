"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { priorNySessionCandidate, validateDailyReport, type DailyReport } from "@/lib/studio/daily-report";
import { notifyStudioReportReady } from "./pwa-controls";
import { recordStudioReportNotice } from "@/lib/notification-preferences";
import styles from "./automatic-daily-report.module.css";

type View = { report: DailyReport | null; origin: "stored" | "on-demand" | null; store: "checking" | "stored" | "empty" | "unavailable"; message: string };
const initial: View = { report: null, origin: null, store: "checking", message: "Checking for an archived session report…" };
const utc = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const formatted = (date: string | null) => date ? utc.format(new Date(date)) + " UTC" : "Unavailable";
const pct = (value: number | null) => value === null ? "Unavailable" : `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;

async function readReport(mode: "stored" | "on-demand", signal: AbortSignal) {
  const response = await fetch(`/api/studio/report${mode === "on-demand" ? "?mode=on-demand" : ""}`, { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Report unavailable");
  const result = await response.json();
  if (!result || typeof result !== "object") throw new Error("Invalid report");
  const report = validateDailyReport(result.report);
  if ((mode === "stored" && result.status === "stored" || mode === "on-demand" && result.status === "on-demand") && report) return { report, status: mode } as const;
  if (mode === "stored" && result.status === "empty") return { report: null, status: "empty" as const };
  return { report: null, status: "unavailable" as const };
}

export function AutomaticDailyReport({ autoGenerate = true }: { autoGenerate?: boolean }) {
  const [view, setView] = useState<View>(initial);
  const [working, setWorking] = useState(true);
  const active = useRef<AbortController | null>(null);

  async function generate(controller: AbortController, store: View["store"]) {
    try {
      const result = await readReport("on-demand", controller.signal);
      if (active.current !== controller) return;
      if (!result.report) throw new Error("Report unavailable");
      setView({ report: result.report, origin: "on-demand", store, message: "Generated from available sources. This is not a saved session archive." });
    } catch {
      if (active.current !== controller) return;
      setView(previous => ({ ...previous, store, message: "Could not generate the latest report. Any report still shown is from its displayed date." }));
    } finally { if (active.current === controller) { active.current = null; setWorking(false); } }
  }

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 45_000);
    void (async () => {
      let store: View["store"] = "unavailable";
      try {
        const result = await readReport("stored", controller.signal);
        if (active.current !== controller) return;
        if (result.report) {
          const candidate = priorNySessionCandidate(new Date());
          const delayed = candidate !== null && result.report.session !== null && result.report.session < candidate;
          setView({ report: result.report, origin: "stored", store: "stored", message: delayed ? "Last saved session predates the preceding New York weekday. An exchange holiday, missing evidence or archive delay is possible." : "Latest saved session. Its displayed dates indicate when it was observed, not when you opened this page." });
          setWorking(false); active.current = null; return;
        }
        store = result.status === "empty" ? "empty" : "unavailable";
      } catch { /* Missing archive is not evidence of a successful nightly run. */ }
      if (active.current !== controller) return;
      if (autoGenerate && !controller.signal.aborted) await generate(controller, store);
      else {
        setView({ report: null, origin: null, store, message: store === "empty" ? "No archived session report exists yet." : "Session archive is unavailable or not configured." });
        setWorking(false); active.current = null;
      }
    })().finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); active.current?.abort(); active.current = null; };
  }, [autoGenerate]);

  useEffect(() => {
    if (!view.report || !view.report.session) return;
    const report = view.report;
    function notify() {
      if (document.visibilityState !== "visible") return;
      recordStudioReportNotice(report, view.origin === "stored");
      void notifyStudioReportReady(report.session!);
    }
    notify();
    document.addEventListener("visibilitychange", notify);
    return () => document.removeEventListener("visibilitychange", notify);
  }, [view.report, view.origin]);

  async function refresh() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller; setWorking(true);
    const timeout = window.setTimeout(() => controller.abort(), 45_000);
    try { await generate(controller, view.store); } finally { window.clearTimeout(timeout); }
  }

  const r = view.report;
  const candidate = r ? priorNySessionCandidate(new Date()) : null;
  const potentiallyDelayed = view.origin === "stored" && candidate !== null && r?.session != null && r.session < candidate;
  return <section className={`${styles.card} panel`} aria-labelledby="automatic-daily-heading">
    <div className={styles.heading}>
      <div><p className="eyebrow">US market session research</p><h2 id="automatic-daily-heading">Latest session report</h2><p className="muted">Market, company evidence and material news coverage. No manual ticker or benchmark selection is needed.</p></div>
      <button type="button" className="control" onClick={refresh} disabled={working}>{working ? "Checking sources…" : "Refresh research"}</button>
    </div>
    <div className={styles.meta}>
      <span className="badge" data-status={view.origin === "stored" && !potentiallyDelayed ? "ok" : "stale"}>{view.origin === "stored" ? potentiallyDelayed ? "Archive may be delayed" : "Archived session" : view.origin === "on-demand" ? "On demand, not archived" : "Not yet available"}</span>
      {r && <span className="badge" data-status={r.status === "ready" ? "ok" : "stale"}>{r.status === "ready" ? "Evidence checked" : "Partial evidence"}</span>}
      <p>{view.store === "stored" ? "Archive available; schedule not independently verified" : view.store === "empty" ? "No session archived yet" : view.store === "checking" ? "Checking archive" : "Archive unavailable or not configured"}</p>
    </div>
    {r && <>
      <div className={styles.meta}><p>US session: <strong>{r.session ?? "Unconfirmed"}</strong></p><p>Generated: <time dateTime={r.generatedAt}>{formatted(r.generatedAt)}</time></p></div>
      <dl className={styles.stats}>
        <div className={styles.stat}><dt>Broad-market direction</dt><dd>{r.market.regime}</dd><p>SPY session proxy, split-adjusted IEX price change: {pct(r.market.return1d)}</p><p>Observation: {r.market.asOf ?? "Unavailable"} · {r.market.status}</p></div>
        <div className={styles.stat}><dt>Company research</dt><dd>{r.coverage.researched} of {r.coverage.requested}</dd><p>Research evidence complete; {r.coverage.underReview} under review and {r.coverage.insufficient} insufficient.</p></div>
        <div className={styles.stat}><dt>Material developments in available feed</dt><dd>{r.news.materialCount === null ? "Unavailable" : r.news.materialCount}</dd><p>Alpaca news coverage only. Zero is not proof nothing happened.</p></div>
      </dl>
      <ul className={styles.readout}><li>Benchmark data retrieved: {formatted(r.market.retrievedAt)}. Price return excludes dividends.</li><li>News feed retrieved: {formatted(r.news.retrievedAt)}. News can be delayed, incomplete, or require review.</li><li>Check the <Link href="/" className="underline">research overview</Link> for company-level reasoning and caution flags.</li></ul>
    </>}
    <p className={styles.message} role="status">{working ? "Checking report availability and eligible research sources…" : view.message}</p>
    <p className={styles.foot}>Public research metadata only. Paper trading and your private notebook are separate. This report does not evaluate your private paper fills, approve strategy changes, or execute trades.</p>
  </section>;
}
