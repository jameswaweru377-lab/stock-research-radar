"use client";
import { useMemo } from "react";
import { CompanyLogo } from "./company-logo";
import { classifyLifecycle, lifecycleYearsFromHistory, PHASE_LABEL, PHASE_ORDER, type LifecycleHistoryPoint } from "@/lib/sec/lifecycle-phase";
import { phaseYardsticks, type Yardstick } from "@/lib/sec/lifecycle-yardsticks";
import type { SecFinancialFact } from "@/lib/sec/types";
import styles from "./lifecycle-phase-card.module.css";

// Illustrative shapes only (not this company's figures): revenue, operating profit and cash
// returned to shareholders across the five phases, drawn around a $0 line at y = 200, shifted down 24.
// Each line is split where its meaning changes: losses, profits, cash returned, then decline.
const HEADER: Record<string, [string, string?]> = { startup: ["Startup"], "hyper-growth": ["Hyper", "growth"], "operating-leverage": ["Operating", "leverage"], "capital-return": ["Capital", "return"], decline: ["Decline"] };
const REVENUE = "M10,190 C120,188 160,184 200,178 C270,168 330,150 400,134 C480,114 540,96 600,86 C690,72 760,68 800,68";
const LOSSES = "M10,202 C70,232 140,256 200,256 C270,256 340,232 400,200";
const PROFIT = "M400,200 C480,170 540,150 600,140 C690,128 760,124 800,124";
const RETURNED = "M600,200 C680,182 760,166 800,162";
const DECLINE = ["M800,68 C860,72 910,96 950,134", "M800,124 C850,128 885,152 910,190", "M800,162 C830,166 852,184 864,214"];
const yardstickValue = (y: Yardstick) => y.value === null ? "Unavailable" : y.unit === "multiple" ? y.value.toFixed(1) + "×" : y.unit === "months" ? Math.round(y.value) + " months" : (y.unit === "percent" && y.id === "growth" && y.value > 0 ? "+" : "") + y.value.toFixed(1) + "%";
const pct = (v: number | null, points = false) => v === null ? "Unavailable" : (v > 0 ? "+" : "") + v.toFixed(1) + (points ? " points" : "%");

/** Lifecycle phase (lifecycle-v1, docs/LIFECYCLE_PHASE_SPEC.md) as a chart: the five phases with the
 * company's logo and name under its current one. Display only: the research priority does not use it. */
export function LifecyclePhaseCard({ history, sic, entityType, symbol, name, price = null, priceDate = null, trail = [] }: { history: Record<string, SecFinancialFact[]>; sic: string | null; entityType: string | null; symbol: string; name: string; price?: number | null; priceDate?: string | null; trail?: LifecycleHistoryPoint[] }) {
  const { result, yardsticks } = useMemo(() => {
    const now = new Date(), years = lifecycleYearsFromHistory(history, now);
    const result = classifyLifecycle({ years, sic, entityType });
    return { result, yardsticks: result.phase ? phaseYardsticks(result.phase, years[0] ?? null, result.metrics.growth, history, price, now, result.metrics.growthYears) : [] };
  }, [history, sic, entityType, price]);
  const current = result.phase ? PHASE_ORDER.indexOf(result.phase) : -1, m = result.metrics, years = result.fiscalYearEnds.slice(0, 4).reverse();
  const summary = result.phase ? `${name} is in the ${PHASE_LABEL[result.phase].toLowerCase()} phase.` : result.status === "not-labelled" ? `${name} is not placed on the lifecycle chart.` : `${name}'s lifecycle phase is unclear.`;
  return <section className="radar-overview-section" id="lifecycle-phase" aria-labelledby="lifecycle-phase-title">
    <h2 id="lifecycle-phase-title">Lifecycle phase</h2>
    <div className={styles.chart}>
      <svg viewBox="0 0 1000 340" role="img" aria-label={summary}>
        {PHASE_ORDER.map((phase, i) => <g key={phase}>
          <rect className={i === current ? styles.current : styles.column} x={i * 200} y={0} width={200} height={340} rx={8} />
          {i > 0 && <line className={styles.divider} x1={i * 200} y1={0} x2={i * 200} y2={340} />}
          <text className={i === current ? styles.phaseCurrent : styles.phase} x={i * 200 + 100} y={HEADER[phase][1] ? 28 : 40} textAnchor="middle">{HEADER[phase].map((line, n) => <tspan key={line} x={i * 200 + 100} dy={n ? 24 : 0}>{line}</tspan>)}</text>
        </g>)}
        <defs>
          {(["decline", "label"] as const).map(kind => <marker key={kind} id={`lc-arrow-${kind}`} viewBox="0 0 10 10" refX={8} refY={5} markerUnits="userSpaceOnUse" markerWidth={kind === "decline" ? 18 : 12} markerHeight={kind === "decline" ? 18 : 12} orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" className={styles[`head_${kind}`]} />
          </marker>)}
        </defs>
        <g transform="translate(0 24)" aria-hidden="true">
          <line className={styles.zero} x1={0} y1={200} x2={1000} y2={200} />
          <text className={styles.label} x={520} y={222}>$0</text>
          <path className={styles.revenue} d={REVENUE} />
          <path className={styles.losses} d={LOSSES} />
          <path className={styles.profit} d={PROFIT} />
          <path className={styles.returned} d={RETURNED} />
          {DECLINE.map(d => <path key={d} className={styles.decline} d={d} markerEnd="url(#lc-arrow-decline)" />)}
          <text className={styles.revenueText} x={250} y={150}>Revenue</text>
          <text className={styles.profitText} x={470} y={146}>Profits</text>
          <path className={styles.pointer} d="M262,288 L212,262" markerEnd="url(#lc-arrow-label)" />
          <text className={styles.lossText} x={268} y={296}>Losses peak</text>
          <path className={styles.pointer} d="M428,246 L406,210" markerEnd="url(#lc-arrow-label)" />
          <text className={styles.profitText} x={432} y={262}>Breakeven</text>
          <path className={styles.pointer} d="M628,246 L606,210" markerEnd="url(#lc-arrow-label)" />
          <text className={styles.returnedText} x={632} y={262}>Dividends and</text>
          <text className={styles.returnedText} x={632} y={282}>buybacks</text>
        </g>
      </svg>
      <div className={styles.marks}>
        {PHASE_ORDER.map((phase, i) => <div key={phase} className={styles.badge}>
          {i === current && <><CompanyLogo symbol={symbol} size={32} /><span>{name}</span>{result.confidence === "low" && <span className={styles.early}>early read</span>}</>}
        </div>)}
      </div>
      {current < 0 && <p className={styles.note}>{result.status === "not-labelled" ? "Banks, insurers, REITs and funds are not placed on this chart." : "Phase unclear: " + result.reason}</p>}
    </div>
    {result.status !== "not-labelled" && trail.length > 1 && <PhaseTrail points={trail} />}
    {result.phase && yardsticks.length > 0 && <div className={styles.yardsticks}>
      <h3>Measures that suit {PHASE_LABEL[result.phase].toLowerCase()}</h3>
      <dl>{yardsticks.map(y => <div key={y.id} title={y.note}><dt>{y.label}</dt><dd>{yardstickValue(y)}</dd><small>{y.note}</small></div>)}</dl>
      <p className="muted">{priceDate ? `Price from the ${priceDate} close. ` : ""}Uses the latest reported share count; a recent split can distort it. Research context, not a buy or sell signal.</p>
    </div>}
    <details>
      <summary className="muted">Why this phase</summary>
      <p>{result.reason}</p>
      {result.flags.length > 0 && <ul>{result.flags.map(flag => <li key={flag}>{flag}</li>)}</ul>}
      {result.status !== "not-labelled" && <p className="muted">Revenue growth, yearly average over {m.growthYears ?? "recent"} years {pct(m.growth)} · operating margin {m.marginMedian === null ? "unavailable" : m.marginMedian.toFixed(1) + "%"} · margin trend {pct(m.marginTrend, true)} · cash returned {m.cashReturn === null ? "unavailable" : Math.round(m.cashReturn) + "%"} of operating cash flow.</p>}
      <p className="muted">{years.length ? `SEC annual reports for fiscal years ending ${years.join(", ")}. ` : ""}The lines show the typical shape of each phase, not this company&apos;s figures. Research context only.</p>
    </details>
  </section>;
}

const fiscalLabel = (end: string) => "FY" + end.slice(0, 4);
/** Where the company sat at each of the last fiscal years, using only the filings available then. */
function PhaseTrail({ points }: { points: LifecycleHistoryPoint[] }) {
  const placed = points.map((p, i) => ({ ...p, i, column: p.phase ? PHASE_ORDER.indexOf(p.phase) : -1 }));
  const inColumn = (column: number) => placed.filter(p => p.column === column);
  const x = (p: (typeof placed)[number]) => {
    const same = inColumn(p.column), k = same.findIndex(q => q.i === p.i);
    return p.column * 200 + 100 + (k - (same.length - 1) / 2) * 46;
  };
  const labelled = placed.filter(p => p.column >= 0), last = placed[placed.length - 1];
  return <div className={styles.trail}>
    <h3>Phase over the last {points.length} years</h3>
    <svg viewBox="0 0 1000 90" aria-hidden="true">
      {PHASE_ORDER.map((phase, i) => i > 0 && <line key={phase} className={styles.divider} x1={i * 200} y1={0} x2={i * 200} y2={90} />)}
      {labelled.slice(1).map((p, n) => {
        const a = x(labelled[n]), b = x(p), lift = Math.min(30, Math.abs(b - a) / 5);
        return <path key={p.end} className={styles.trailLine} d={`M${a},40 Q${(a + b) / 2},${40 - 2 * lift} ${b},40`} />;
      })}
      {labelled.map(p => <g key={p.end}>
        <circle className={p.i === last.i ? styles.trailNow : styles.trailDot} cx={x(p)} cy={40} r={p.i === last.i ? 11 : 8} />
        <text className={styles.trailYear} x={x(p)} y={80} textAnchor="middle">{"FY" + p.end.slice(2, 4)}</text>
      </g>)}
    </svg>
    <p className={styles.trailText}>{points.map(p => `${fiscalLabel(p.end)}: ${p.phase ? PHASE_LABEL[p.phase] : p.status === "not-labelled" ? "not labelled" : "unclear"}`).join(" → ")}</p>
    <p className="muted">Each year uses only the SEC figures filed within 125 days of its year end, before any later restatement.</p>
  </div>;
}
