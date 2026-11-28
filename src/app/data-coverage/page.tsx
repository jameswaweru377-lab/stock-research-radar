import type { Metadata } from "next";
import { SourceBadge } from "@/components/source-badge";
import { getStockProvider } from "@/lib/data/provider";

export const metadata: Metadata = { title: "Data coverage" };

export default async function CoveragePage() {
  const coverage = await getStockProvider().getCoverage();
  return (
    <div className="space-y-5">
      <h1 className="text-4xl font-semibold tracking-tight">Data coverage</h1>
      <p className="muted">This release covers 11 research profiles. It has no verified price, imported market data or issuer financial figures.</p>
      <section className="panel flex flex-wrap gap-3 p-4" aria-label="Source status legend">
        <span><SourceBadge status="demo" source="Bundled seed" /> Bundled examples</span>
        <span><SourceBadge status="ok" source="Verified provider" /> With provenance</span>
        <span><SourceBadge status="delayed" source="Delayed provider" /> Published with a delay</span>
        <span><SourceBadge status="stale" source="Stale provider" /> Beyond freshness limit</span>
        <span><SourceBadge status="imported" source="User export" /> User supplied</span>
        <span><SourceBadge status="unavailable" source="No feed" /> Missing coverage</span>
      </section>
      <div className="panel overflow-x-auto" role="region" aria-label="Data coverage matrix" tabIndex={0}>
        <table className="data-table">
          <thead><tr>{["View", "Status", "Source", "As of", "Coverage detail"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{coverage.map(({ view, result, detail }) => (
            <tr key={view}><th scope="row">{view}</th><td><SourceBadge {...result} /></td><td>{result.source}</td><td>{result.asOf ?? "—"}</td><td>{detail}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
