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
const sessionDay = (day: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(day + "T12:00:00Z"));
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

/** The report's market trend in plain words. It describes months (50- and 200-day averages), not the day's move shown beside it. */
export const trendLabel = (regime: string) => ({ "Bullish trend": "Rising", "Bearish trend": "Falling", "Sideways market": "No clear trend", "High volatility": "Choppy, big swings", "Crisis conditions": "Crisis" } as Record<string, string>)[regime] ?? regime;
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
  const move = r?.market.return1d ?? null, mood = move === null ? undefined : move > 0 ? "up" : move < 0 ? "down" : undefined;
  return <section className={styles.card} aria-labelledby="automatic-daily-heading">
    <div className="d-between" style={{ alignItems: "center" }}>
      <div><h2 id="automatic-daily-heading" className="d-h2">Latest session report</h2><p className="d-note">{r?.session ? "New York session of " + sessionDay(r.session) : working ? "Looking for the last report" : "No confirmed session yet"}{potentiallyDelayed && ", may be out of date"}</p></div>
      <button type="button" className="d-btn" data-soft onClick={refresh} disabled={working}>{working ? "Checking…" : "Refresh"}</button>
    </div>
    {r && <div className={styles.stats}>
      <div className={styles.market} data-mood={mood}><h3>Trend over recent months</h3><strong>{trendLabel(r.market.regime)}</strong><p>That day: <b>{pct(move)}</b> S&amp;P 500 fund (SPY)</p></div>
      <div className={styles.stat} data-kind="tech" data-tint><h3>Companies checked</h3><strong>{r.coverage.researched} <small>of {r.coverage.requested}</small></strong>
        <div className={styles.parts} aria-hidden="true">{([["done", r.coverage.researched], ["look", r.coverage.underReview], ["thin", r.coverage.insufficient]] as const).map(([part, size]) => size > 0 && <i key={part} data-part={part} style={{ flexGrow: size }}/>)}</div>
        <p>{r.coverage.underReview} under review, {r.coverage.insufficient} without enough evidence</p></div>
      <div className={styles.stat} data-kind="media" data-tint><h3>News that could matter</h3><strong>{r.news.materialCount ?? "Unavailable"}</strong><p>{r.news.materialCount === 0 ? "None found in our feed. That is not proof nothing happened." : "From the Alpaca news feed only"}</p></div>
    </div>}
    {(working || !r || view.message.startsWith("Could not")) && <p className={styles.message} role="status">{working ? "Checking report availability and eligible research sources…" : view.message}</p>}
    <details className="d-fold"><summary>Times, sources and limits</summary>
      {r && !working && <p>{view.message}</p>}
      {r && <dl>
        <div><dt>Report made</dt><dd><time dateTime={r.generatedAt}>{formatted(r.generatedAt)}</time></dd></div>
        <div><dt>Market price</dt><dd>{r.market.asOf ?? "Unavailable"} session, {r.market.status}. Read {formatted(r.market.retrievedAt)}. Split-adjusted IEX price change, without dividends.</dd></div>
        <div><dt>News</dt><dd>Read {formatted(r.news.retrievedAt)}. News can be late or incomplete.</dd></div>
        <div><dt>Evidence</dt><dd>{r.status === "ready" ? "Evidence checked" : "Partial evidence"}. {view.origin === "stored" ? "Saved session report" : "Made on request, not saved"}. {view.store === "stored" ? "Archive available; its schedule is not independently verified." : view.store === "empty" ? "No session archived yet." : "Archive unavailable or not configured."}</dd></div>
      </dl>}
      <p>For the reasoning on each company, open the <Link href="/">overview</Link>. This report uses public research only. It does not look at your practice trades, change a strategy or place an order.</p>
    </details>
  </section>;
}
