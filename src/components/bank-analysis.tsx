import type { SecResearchResult } from "../lib/sec/service";
import { deriveBankAnalysis, deriveFilingDiligence, type BankAnalysis, type BankMetric, type FilingDiligence } from "../lib/studio/bank-analysis";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const percentage = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 });

function metricValue(metric: BankMetric): string {
  if (metric.status !== "reported" || metric.value === null) return "Unavailable";
  return metric.unit === "percent" ? percentage.format(metric.value / 100) : usd.format(metric.value);
}

export function BankAnalysisView({ evidence }: { evidence: BankAnalysis }) {
  return <section className="panel space-y-4 p-5" aria-labelledby="bank-analysis-heading">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="eyebrow">Financial sector</p>
        <h2 id="bank-analysis-heading" className="text-2xl font-semibold">Bank-specific evidence</h2>
        <p className="muted text-sm">Capital, credit quality, funding and interest income from standardized SEC facts.</p>
      </div>
      <span className="badge" data-status="unavailable">{evidence.assessment}</span>
    </div>
    <p className="text-sm" role="status">{evidence.reason}</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {evidence.metrics.map(metric => <article key={metric.id} className="rounded-xl border border-[var(--line)] p-3">
        <p className="muted text-xs">{metric.label}</p>
        <p className="text-xl font-semibold tabular-nums">{metricValue(metric)}</p>
        {metric.status === "reported" ? <>
          <p className="muted text-xs">{metric.periodStart ? "Period " + metric.periodStart + " to " + metric.periodEnd : "As of " + metric.periodEnd}</p>
          <p className="muted text-xs">{metric.sourceUrl ? <a href={metric.sourceUrl} target="_blank" rel="noreferrer" className="underline">{metric.form} · filed {metric.filed}</a> : "Filing unavailable"}</p>
          <p className="muted break-all text-xs">SEC tag: {metric.tag}</p>
        </> : <p className="muted text-xs">No eligible standardized observation.</p>}
      </article>)}
    </div>
    <p className="muted text-xs">Source: {evidence.source} · Retrieved {evidence.retrievedAt ?? "Unavailable"}</p>
    <ul className="muted list-disc space-y-1 pl-5 text-xs">{evidence.limitations.map(limit => <li key={limit}>{limit}</li>)}</ul>
  </section>;
}

export function BankAnalysisPanel({ symbol, sec }: { symbol: string; sec: SecResearchResult }) {
  return <BankAnalysisView evidence={deriveBankAnalysis(symbol, sec)}/>;
}

export function FilingDiligenceView({ evidence }: { evidence: FilingDiligence }) {
  return <section className="panel space-y-3 p-5" aria-labelledby="filing-diligence-heading">
    <div>
      <p className="eyebrow">Company disclosures</p>
      <h2 className="text-xl font-semibold" id="filing-diligence-heading">Filing review guide</h2>
      <p className="muted text-sm">{evidence.reason}</p>
    </div>
    {evidence.filings.length > 0 && <ul className="grid gap-2 sm:grid-cols-2">
      {evidence.filings.map(filing => <li key={filing.accession} className="rounded-lg border border-[var(--line)] p-3 text-sm">
        <a className="font-semibold underline" href={filing.url} target="_blank" rel="noreferrer">{filing.form} · filed {filing.filed}</a>
        <p className="muted text-xs">Reporting period: {filing.reportDate ?? "Unavailable"}</p>
      </li>)}
    </ul>}
    <h3 className="text-sm font-semibold">Questions to investigate in the disclosures</h3>
    <ul className="list-disc space-y-1 pl-5 text-sm">{evidence.topics.map(topic => <li key={topic}>{topic}</li>)}</ul>
    <p className="muted text-xs">Source: {evidence.source} · Retrieved {evidence.retrievedAt ?? "Unavailable"}</p>
  </section>;
}

export function FilingDiligencePanel({ sector, industry, sec }: { sector: string; industry: string; sec: SecResearchResult }) {
  return <FilingDiligenceView evidence={deriveFilingDiligence(sector,industry,sec)}/>;
}
