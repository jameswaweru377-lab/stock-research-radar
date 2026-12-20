"use client";
import { useMemo } from "react";
import { CompanyLogo } from "./company-logo";
import { classifyLifecycle, lifecycleYearsFromHistory, PHASE_LABEL, PHASE_ORDER } from "@/lib/sec/lifecycle-phase";
import type { SecFinancialFact } from "@/lib/sec/types";
import styles from "./lifecycle-phase-card.module.css";

// Illustrative shapes only (not this company's figures): revenue, operating profit and cash
// returned to shareholders across the five phases, drawn around a $0 line at y = 200, shifted down 24.
const HEADER: Record<string, [string, string?]> = { startup: ["Startup"], "hyper-growth": ["Hyper", "growth"], "operating-leverage": ["Operating", "leverage"], "capital-return": ["Capital", "return"], decline: ["Decline"] };
const REVENUE = "M10,190 C120,188 160,184 200,178 C270,168 330,150 400,134 C480,114 540,96 600,86 C690,72 760,68 800,68 C870,72 930,100 990,140";
const PROFIT = "M10,202 C70,232 140,256 200,256 C270,256 340,232 400,200 C480,170 540,150 600,140 C690,128 760,124 800,124 C870,130 930,168 990,214";
const RETURNED = "M600,200 C680,182 760,166 800,162 C870,166 930,194 990,232";
const pct = (v: number | null, points = false) => v === null ? "Unavailable" : (v > 0 ? "+" : "") + v.toFixed(1) + (points ? " points" : "%");

/** Lifecycle phase (lifecycle-v1, docs/LIFECYCLE_PHASE_SPEC.md) as a chart: the five phases with the
 * company's logo and name under its current one. Display only: the research priority does not use it. */
export function LifecyclePhaseCard({ history, sic, entityType, symbol, name }: { history: Record<string, SecFinancialFact[]>; sic: string | null; entityType: string | null; symbol: string; name: string }) {
  const result = useMemo(() => classifyLifecycle({ years: lifecycleYearsFromHistory(history, new Date()), sic, entityType }), [history, sic, entityType]);
  const current = result.phase ? PHASE_ORDER.indexOf(result.phase) : -1, m = result.metrics, years = result.fiscalYearEnds.slice(0, 4).reverse();
  const summary = result.phase ? `${name} is in the ${PHASE_LABEL[result.phase].toLowerCase()} phase.` : result.status === "not-labelled" ? `${name} is not placed on the lifecycle chart.` : `${name}'s lifecycle phase is unclear.`;
  return <section className="radar-overview-section" id="lifecycle-phase" aria-labelledby="lifecycle-phase-title">
    <h2 id="lifecycle-phase-title">Lifecycle phase</h2>
    <div className={styles.chart}>
      <svg viewBox="0 0 1000 324" role="img" aria-label={summary}>
        {PHASE_ORDER.map((phase, i) => <g key={phase}>
          <rect className={i === current ? styles.current : styles.column} x={i * 200} y={0} width={200} height={324} rx={8} />
          {i > 0 && <line className={styles.divider} x1={i * 200} y1={0} x2={i * 200} y2={324} />}
          <text className={i === current ? styles.phaseCurrent : styles.phase} x={i * 200 + 100} y={HEADER[phase][1] ? 28 : 40} textAnchor="middle">{HEADER[phase].map((line, n) => <tspan key={line} x={i * 200 + 100} dy={n ? 24 : 0}>{line}</tspan>)}</text>
        </g>)}
        <g transform="translate(0 24)" aria-hidden="true">
          <line className={styles.zero} x1={0} y1={200} x2={1000} y2={200} />
          <text className={styles.label} x={412} y={222}>$0</text>
          <path className={styles.revenue} d={REVENUE} />
          <path className={styles.profit} d={PROFIT} />
          <path className={styles.returned} d={RETURNED} />
          <text className={styles.label} x={222} y={160}>Revenue</text>
          <text className={styles.label} x={612} y={168}>Profit</text>
          <text className={styles.label} x={612} y={226}>Dividends and buybacks</text>
        </g>
      </svg>
      <div className={styles.marks}>
        {PHASE_ORDER.map((phase, i) => <div key={phase} className={styles.badge}>
          {i === current && <><CompanyLogo symbol={symbol} size={32} /><span>{name}</span>{result.confidence === "low" && <span className={styles.early}>early read</span>}</>}
        </div>)}
      </div>
      {current < 0 && <p className={styles.note}>{result.status === "not-labelled" ? "Banks, insurers, REITs and funds are not placed on this chart." : "Phase unclear: " + result.reason}</p>}
    </div>
    <details>
      <summary className="muted">Why this phase</summary>
      <p>{result.reason}</p>
      {result.flags.length > 0 && <ul>{result.flags.map(flag => <li key={flag}>{flag}</li>)}</ul>}
      {result.status !== "not-labelled" && <p className="muted">Revenue growth a year {pct(m.growth)} · operating margin {m.marginMedian === null ? "unavailable" : m.marginMedian.toFixed(1) + "%"} · margin trend {pct(m.marginTrend, true)} · cash returned {m.cashReturn === null ? "unavailable" : Math.round(m.cashReturn) + "%"} of operating cash flow.</p>}
      <p className="muted">{years.length ? `SEC annual reports for fiscal years ending ${years.join(", ")}. ` : ""}The lines show the typical shape of each phase, not this company&apos;s figures. Research context only.</p>
    </details>
  </section>;
}
