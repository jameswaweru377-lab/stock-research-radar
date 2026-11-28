import { getCuratedUpcomingEvents, type IssuerEventEvidence, type ShareCountEvidence, type ShareObservation } from "../lib/sec/events";

const secCacheNote = "SEC data use the existing six-hour revalidation policy. The check timestamp is when the app read the response, not a guarantee of the upstream response age; this is not live disclosure monitoring.";
const shareFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
function countCard(label: string, row: ShareObservation) {
  return <div className="rounded-lg border border-[var(--line)] p-3">
    <p className="muted text-xs">{label}</p>
    <p className="text-xl font-semibold tabular-nums">{shareFormatter.format(row.shares)}</p>
    <p className="muted text-xs">As of {row.asOf}</p>
    <a className="text-xs underline" href={row.url} target="_blank" rel="noopener noreferrer">{row.form} · filed {row.filed}</a>
  </div>;
}
function sourceCheck(value: string | null | undefined) {
  return value ? <time dateTime={value}>{value}</time> : "Unavailable";
}
function EvidenceStatus({ status }: { status: "ok" | "partial" | "unavailable" }) {
  return <span className="badge" data-status={status === "partial" ? "delayed" : status}>
    {status === "ok" ? "Reported evidence" : status === "partial" ? "Limited evidence" : "Unavailable"}
  </span>;
}

export function OwnershipPanel({ evidence }: { evidence?: ShareCountEvidence }) {
  const latest = evidence?.latest;
  const comparison = evidence?.comparison;
  return <section id="dilution" className="panel space-y-3 p-5" aria-labelledby="ownership-heading">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="ownership-heading" className="text-xl font-semibold">Ownership and dilution research</h2>
      <EvidenceStatus status={evidence?.status ?? "unavailable"} />
    </div>
    {latest ? <>
      <p className="muted text-sm">Actual reported common shares outstanding, not weighted-average EPS or shares issued.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {countCard("Latest validated reported count", latest)}
        {comparison && countCard("Comparable count about a year earlier", comparison.prior)}
      </div>
      {comparison ? <p className="rounded-lg bg-[var(--soft)] p-3 text-sm"><span className="font-semibold">Raw reported count change:</span> {comparison.changePercent > 0 ? "+" : ""}{comparison.changePercent.toFixed(1)}% over {comparison.daysApart} days. {comparison.basis}.</p> : <p className="muted text-sm">Comparable year-earlier count unavailable.</p>}
      <p className="muted break-all text-xs">Source tag: {latest.taxonomy}:{latest.tag}</p>
    </> : <p className="muted text-sm">Shares outstanding unavailable. Missing or ambiguous counts do not establish dilution.</p>}
    {evidence?.reason && <p className="muted text-sm">{evidence.reason}</p>}
    <p className="muted text-xs">Actual shareholder positions, voting ownership and issuance reasons are not determined from this aggregate share-count evidence.</p>
    <p className="muted text-xs">Source: SEC EDGAR Company Facts · Checked {sourceCheck(evidence?.checkedAt)}. {secCacheNote}</p>
  </section>;
}

export function IssuerEventsPanel({ symbol, evidence, now = new Date() }: { symbol: string; evidence?: IssuerEventEvidence; now?: Date }) {
  const upcoming = getCuratedUpcomingEvents(symbol, now);
  return <section id="catalysts" className="panel space-y-4 p-5" aria-labelledby="catalysts-heading">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="catalysts-heading" className="text-xl font-semibold">Catalysts and filings</h2>
      <EvidenceStatus status={evidence?.status ?? "unavailable"} />
    </div>
    <div className="space-y-2">
      <h3 className="font-semibold">Upcoming announced events</h3>
      {upcoming.length ? <ul className="space-y-2">
        {upcoming.map(event => <li key={event.scheduledAt} className="rounded-lg border border-[var(--line)] p-3 text-sm">
          <span className="badge">{event.kind}</span>
          <p className="font-semibold">{event.title}</p>
          <p><time dateTime={event.scheduledAt}>{event.scheduledAt.slice(0, 16).replace("T", " ")} UTC</time><span className="muted"> · {new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(new Date(event.scheduledAt))} EAT</span></p>
          <p className="muted text-xs">Manually verified on {event.verifiedOn}. Schedule may change.</p>
          <div className="flex flex-wrap gap-3 text-xs">
            <a href={event.url} target="_blank" rel="noopener noreferrer" className="underline">Official announcement</a>
            <a href={event.corroborationUrl} target="_blank" rel="noopener noreferrer" className="underline">Official schedule confirmation</a>
          </div>
        </li>)}
      </ul> : <p className="muted text-sm">No independently verified upcoming dates are available for this issuer. No estimated earnings date is substituted.</p>}
      <p className="muted text-xs">This is a limited manually checked investor-relations calendar, not an automated feed. Future entries expire after seven days without re-verification and passed events are hidden. Always reconfirm the issuer&apos;s official schedule.</p>
    </div>
    <div className="space-y-2 border-t border-[var(--line)] pt-3">
      <h3 className="font-semibold">Reported SEC current reports</h3>
      <p className="muted text-xs">Past disclosures, separate from upcoming events. Review topics come from issuer-submitted filing item codes, not a reading of the disclosure body or an assessment of market impact.</p>
      {evidence?.events.length ? <ul className="space-y-2">
        {evidence.events.map(event => <li key={event.accession} className="rounded-lg border border-[var(--line)] p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <a href={event.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{event.form} · filed {event.filed}</a>
            {event.review && <span className="badge" data-status="delayed">Review topic</span>}
          </div>
          {event.reportDate && <p className="muted text-xs">Report date: {event.reportDate}</p>}
          {event.topics.length ? <ul className="mt-1 list-disc space-y-1 pl-4 text-xs">
            {event.topics.map(topic => <li key={topic.code}><span className="font-semibold">{topic.code}</span> · {topic.label}</li>)}
          </ul> : <p className="muted text-xs">{event.form.startsWith("6-K") ? "Foreign issuer report; specific event details are not inferred." : "Filing item details unavailable. Read the official submission."}</p>}
        </li>)}
      </ul> : <p className="muted text-sm">{evidence?.status === "ok" ? "No qualifying recent current reports returned." : "Recent current-report evidence unavailable."}</p>}
      <p className="muted text-xs">{evidence?.reason ?? "No validated SEC submissions were available."}</p>
      <p className="muted text-xs">Source: SEC EDGAR Submissions · Checked {sourceCheck(evidence?.checkedAt)}. {secCacheNote}</p>
      <a href="https://www.sec.gov/submit-filings/filer-support-resources/how-do-i-guides/understand-automated-conformance-rules-for-edgar-data-fields" className="underline text-xs" target="_blank" rel="noopener noreferrer">Official SEC item-code reference</a>
    </div>
  </section>;
}
