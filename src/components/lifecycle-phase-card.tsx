"use client";
import { useMemo } from "react";
import { classifyLifecycle, lifecycleSummary, lifecycleYearsFromHistory } from "@/lib/sec/lifecycle-phase";
import type { SecFinancialFact } from "@/lib/sec/types";

const pct = (v: number | null, points = false) => v === null ? "Unavailable" : (v > 0 ? "+" : "") + v.toFixed(1) + (points ? " points" : "%");

/** Lifecycle phase (lifecycle-v1, docs/LIFECYCLE_PHASE_SPEC.md) from the company's SEC annual reports.
 * Display only: the research priority score does not use it. */
export function LifecyclePhaseCard({ history, sic, entityType }: { history: Record<string, SecFinancialFact[]>; sic: string | null; entityType: string | null }) {
  const result = useMemo(() => classifyLifecycle({ years: lifecycleYearsFromHistory(history, new Date()), sic, entityType }), [history, sic, entityType]);
  const m = result.metrics, years = result.fiscalYearEnds.slice(0, 4).reverse();
  return <section className="radar-overview-section" id="lifecycle-phase" aria-labelledby="lifecycle-phase-title">
    <h2 id="lifecycle-phase-title">Lifecycle phase</h2>
    <p><strong>{lifecycleSummary(result)}</strong></p>
    <p>{result.reason}</p>
    {result.flags.length > 0 && <ul>{result.flags.map(flag => <li key={flag}>{flag}</li>)}</ul>}
    {result.status !== "not-labelled" && <dl className="radar-trend-rows">
      <div><dt>Revenue growth a year{m.growthYears ? ` (${m.growthYears} yr)` : ""}</dt><dd>{pct(m.growth)}</dd></div>
      <div><dt>Operating margin (3-yr median)</dt><dd>{m.marginMedian === null ? "Unavailable" : m.marginMedian.toFixed(1) + "%"}</dd></div>
      <div><dt>Margin trend</dt><dd>{pct(m.marginTrend, true)}</dd></div>
      <div><dt>Cash returned / operating cash flow</dt><dd>{m.cashReturn === null ? "Unavailable" : Math.round(m.cashReturn) + "%"}</dd></div>
    </dl>}
    <p className="muted">{years.length ? `SEC annual reports for fiscal years ending ${years.join(", ")}. ` : ""}Research context only; the research priority does not use it yet.</p>
  </section>;
}
