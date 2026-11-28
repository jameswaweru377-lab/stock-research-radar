"use client";

import { useEffect, useState } from "react";
import type { CompanyResearch, StudioSnapshot } from "../lib/studio/types";
import { CompanyAnalyst } from "./company-analyst";
import { SectorContextView } from "./sector-context";
import { deriveSectorContext } from "../lib/studio/sector";
import styles from "./stock-performance.module.css";

type LoadState = "loading" | "done" | "error";
function utcTime(value: string | null): string {
  return value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }) + " UTC" : "Unavailable";
}

export function CompanyInsightView({ company, generatedAt, newsCheckedAt, state }: {
  company: CompanyResearch | null; generatedAt: string | null; newsCheckedAt: string | null; state: LoadState;
}) {
  if (state === "loading") return <p className={styles.empty} role="status">Checking historical, financial and recent news evidence…</p>;
  if (!company || state === "error") return <p className={styles.empty} role="status">Company assessment unavailable. No overall score or current investment conclusion is inferred.</p>;
  const eligible = newsCheckedAt !== null && company.status === "researched" && company.score !== null && Number.isFinite(company.score) && company.score >= 0 && company.score <= 100;
  const label = eligible ? "Evidence assessed" : company.status === "under-review" ? "Under review" : "Evidence incomplete";
  const { fundamentals: f, performance: p } = company;
  return <div className={styles.insight}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-semibold">Company assessment</h3>
      <span className="badge" data-status={eligible ? "ok" : company.status === "under-review" ? "stale" : "unavailable"}>{label}</span>
    </div>
    <dl className={styles.metrics}>
      <div className={styles.metric}><dt className="muted text-xs">Research priority</dt><dd className="text-xl font-semibold tabular-nums">{eligible ? `${company.score}/100` : "Not scored"}</dd></div>
      <div className={styles.metric}><dt className="muted text-xs">Financial health</dt><dd className="text-xl font-semibold">{f.financialHealth}</dd></div>
      <div className={styles.metric}><dt className="muted text-xs">Valuation assessment</dt><dd className="text-xl font-semibold">{f.valuation}</dd></div>
    </dl>
    <div className={styles.insightLists}>
      <div><h4 className="font-semibold">What the evidence says</h4>
        {company.reasons.length ? <ul>{company.reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul> : <p className="muted text-sm">Not enough evidence to identify strengths.</p>}
      </div>
      <div><h4 className="font-semibold">What to investigate</h4>
        {company.cautions.length ? <ul>{company.cautions.map((caution, i) => <li key={i}>{caution}</li>)}</ul> : <p className="muted text-sm">No additional flags in the available evidence. This does not establish an absence of risk.</p>}
      </div>
    </div>
    <p className="muted text-xs">Financial period reference: {f.asOf ?? "Unavailable"} · {f.source}. Price session: {p.asOf ?? "Unavailable"} · {p.source}. News checked: {utcTime(newsCheckedAt)}. Assessment generated: {utcTime(generatedAt)}.</p>
    <p className="muted text-xs">The score is a provisional research-priority rubric across tracked companies, not a buy or sell signal, expected return, or probability of success. Coverage can be incomplete.</p>
  </div>;
}

export function StockInsight({ symbol }: { symbol: string }) {
  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [state, setState] = useState<LoadState>("loading");

  useEffect(() => {
    let inFlight = false;
    let validUntil = 0;
    const controller = new AbortController();
    const refresh = async () => {
      if (inFlight || controller.signal.aborted) return;
      inFlight = true;
      if (Date.now() > validUntil) setState("loading");
      try {
        const response = await fetch("/api/studio", { cache: "no-store", signal: controller.signal });
        const result = await response.json() as StudioSnapshot;
        if (!response.ok || !Array.isArray(result.companies) || !result.news || !Number.isFinite(Date.parse(result.generatedAt))) throw new Error("Unavailable");
        if (!controller.signal.aborted) {
          validUntil = Date.parse(result.generatedAt) + 15 * 60_000;
          if (result.news.status === "ok" && result.news.retrievedAt && Number.isFinite(Date.parse(result.news.retrievedAt))) {
            validUntil = Math.min(validUntil, Date.parse(result.news.retrievedAt) + 15 * 60_000);
          }
          setSnapshot(result); setState("done");
        }
      } catch {
        if (!controller.signal.aborted) { setSnapshot(null); setState("error"); }
      } finally { inFlight = false; }
    };
    void refresh();
    // Use the same bounded server snapshot as the overview. Never keep a stale
    // score displayed after a failed refresh.
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 180_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [symbol]);

  const company = snapshot?.companies.find(company => company.symbol === symbol) ?? null;
  return <div className="space-y-4"><CompanyInsightView company={company} generatedAt={snapshot?.generatedAt ?? null} newsCheckedAt={snapshot?.news.status === "ok" ? snapshot.news.retrievedAt : null} state={state} />
  {state==="done"&&company&&snapshot&&<><SectorContextView context={deriveSectorContext(company,snapshot.companies)}/><CompanyAnalyst company={company} market={snapshot.market} news={snapshot.news}/></>}</div>;
}
