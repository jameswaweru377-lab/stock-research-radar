"use client";

import { RESEARCH_PRIORITY_TIER } from "../lib/studio/evidence-tier";
import type { CompanyResearch } from "../lib/studio/types";
import styles from "./stock-performance.module.css";

const formatPercent = (value: number | null | undefined) => value != null && Number.isFinite(value) ? `${value > 0 ? "+" : ""}${value.toFixed(1)}%` : "Unavailable";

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
      <div className={styles.metric}><dt className="muted text-xs">Research priority</dt><dd className="text-xl font-semibold tabular-nums">{eligible ? `${company.score}/100` : "Not scored"}</dd>{eligible && <dd><span className="badge" data-status="stale" title={RESEARCH_PRIORITY_TIER.note}>Evidence: {RESEARCH_PRIORITY_TIER.tier}</span></dd>}</div>
      <div className={styles.metric}><dt className="muted text-xs">Financial health</dt><dd className="text-xl font-semibold">{f.financialHealth}</dd></div>
      <div className={styles.metric}><dt className="muted text-xs">Valuation assessment</dt><dd className="text-xl font-semibold">{f.valuation}</dd></div>
    </dl>
    <div className={styles.insightLists}>
      <div><h4 className="font-semibold">Evidence highlights</h4>
        {company.reasons.length ? <ul>{company.reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul> : <p className="muted text-sm">Not enough evidence to identify strengths.</p>}
      </div>
      <div><h4 className="font-semibold">Cautions and questions</h4>
        {company.cautions.length ? <ul>{company.cautions.map((caution, i) => <li key={i}>{caution}</li>)}</ul> : <p className="muted text-sm">No additional flags in the available evidence. This does not establish an absence of risk.</p>}
      </div>
    </div>
    {eligible && company.methodology && <details className="mt-3">
      <summary className="font-semibold">Score breakdown · {company.methodology.confidence} evidence</summary>
      <p className="text-sm">Health {company.methodology.components.financialHealth}/100 · Growth {company.methodology.components.growth}/100 · Valuation {company.methodology.components.valuation}/100 · Trend {company.methodology.components.trend}/100 · Risk {company.methodology.components.risk}/100</p>
      <p className="muted text-xs">Future demand, industry outlook and competitive advantage: not verified.</p>
      {company.methodology.catalysts.map(event=><p key={event.url}><a href={event.url} target="_blank" rel="noreferrer">{event.title}</a> · {event.scheduledAt}</p>)}
      {(f.businessFilings??[]).map(event=><p key={event.url}><a href={event.url} target="_blank" rel="noreferrer">{event.title}</a> · {event.filed}</p>)}
      <p className="text-xs">Quarterly revenue {formatPercent(f.quarterlyGrowth?.revenue)} · earnings {formatPercent(f.quarterlyGrowth?.earnings)} · reported share-count change {formatPercent(f.shareCountChange?.percent)} (not split-adjusted).</p>
    </details>}
    <p className="muted text-xs">Financial period reference: {f.asOf ?? "Unavailable"} · {f.source}. Price session: {p.asOf ?? "Unavailable"} · {p.source}. News checked: {utcTime(newsCheckedAt)}. Assessment generated: {utcTime(generatedAt)}.</p>
    <p className="muted text-xs">The score is a provisional research-priority rubric across tracked companies, not a buy or sell signal, expected return, or probability of success. Coverage can be incomplete.</p>
  </div>;
}
