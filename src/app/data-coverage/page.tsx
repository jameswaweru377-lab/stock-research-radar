import type { Metadata } from "next";
import Link from "next/link";
import { ConnectionStatus } from "@/components/connection-status";
import { systemStatus } from "@/lib/system-status";
import { SourceBadge } from "@/components/source-badge";
import { getStockProvider } from "@/lib/data/provider";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Data coverage" };

export default async function CoveragePage() {
  const coverage = await getStockProvider().getCoverage();
  return (
    <div className="space-y-5">
      <h1 className="font-semibold tracking-tight">Data coverage &amp; health</h1>
      <p className="muted">The Studio covers 20 curated research profiles. The Discover page searches a wider SEC issuer directory, without ranking every listing. Market discovery scans the full supported SEC exchange-listing catalog daily using consolidated historical SIP observations; missing, OTC and unverified symbols are not treated as covered. The earnings calendar separates confirmed issuer announcements from an optional estimated-date feed. Live pricing and SEC facts depend on server configuration; the browser does not substitute invented data. The matrix below describes the bundled provider, not your private browser imports.</p>
      <ConnectionStatus initial={systemStatus()} />
      <div className="studio-grid" data-layout="main-aside"><div className="panel overflow-x-auto" role="region" aria-label="Data coverage matrix" tabIndex={0}>
        <table className="data-table">
          <thead><tr>{["View", "Status", "Source", "As of", "Coverage detail"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{coverage.map(({ view, result, detail }) => (
            <tr key={view}><th scope="row">{view}</th><td><SourceBadge {...result} /></td><td>{result.source}</td><td>{result.asOf ?? "—"}</td><td>{detail}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <aside className="panel studio-card"><h2 className="font-semibold">Why evidence freshness matters</h2><p className="studio-callout">Missing or stale observations are not treated as zero. A ranking requires sufficient validated market, financial and news evidence.</p><p className="muted text-sm">Configured providers are not necessarily connected. The coverage matrix shows documented support; open individual research profiles to inspect observation timestamps.</p><Link href="/methodology" className="studio-link">Research methodology →</Link><Link href="/developments" className="studio-link">Review material developments →</Link><Link href="/market-data" className="studio-link">Review price adjustments →</Link></aside></div>
      <section className="panel p-4 space-y-3" aria-label="Additional research sources">
        <h2 className="text-xl font-semibold">Additional research coverage</h2>
        <p className="muted">Authorized CSV files can be inspected locally in History. An optional IEX export requires explicit server configuration. Neither source establishes complete US market or point-in-time universe coverage.</p>
        <p className="muted">The paper portfolio accepts user-supplied hypothetical prices and never connects to a broker. Reports and the strategy lab clearly identify evidence gaps.</p>
        <div className="flex flex-wrap gap-3"><Link className="control" href="/discover">Discover US-listed issuers</Link><Link className="control" href="/market-discovery" prefetch={false}>Daily price screen</Link><Link className="control" href="/calendar" prefetch={false}>Earnings calendar</Link><Link className="control" href="/history">Historical data</Link><Link className="control" href="/market-data">Corporate actions</Link><Link className="control" href="/market-analysis">Market regime</Link><Link className="control" href="/portfolio">Paper portfolio</Link><Link className="control" href="/reports">Reports</Link></div>
      </section>
      <section className="panel flex flex-wrap gap-3 p-4" aria-label="Source status legend">
        <span><SourceBadge status="demo" source="Bundled seed" /> Bundled examples</span>
        <span><SourceBadge status="ok" source="Verified provider" /> With provenance</span>
        <span><SourceBadge status="delayed" source="Delayed provider" /> Published with a delay</span>
        <span><SourceBadge status="stale" source="Stale provider" /> Beyond freshness limit</span>
        <span><SourceBadge status="imported" source="User export" /> User supplied</span>
        <span><SourceBadge status="unavailable" source="No feed" /> Missing coverage</span>
      </section>
    </div>
  );
}
