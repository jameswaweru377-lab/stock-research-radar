import Link from "next/link";
import type { Metadata } from "next";
import { ScreenerFilters } from "@/components/screener-filters";
import { FullResearchShortlist } from "@/components/studio-dashboard";
import { getStockProvider } from "@/lib/data/provider";
import { marketSessionOpen } from "@/lib/studio/market-session";

export const metadata: Metadata = { title: "Research Shortlist" };
export const dynamic = "force-dynamic";

export default async function ScreenerPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.slice(0, 80) : "";
  const result = await getStockProvider().listStocks();
  const filters = <div className="space-y-3">
    <ScreenerFilters key={query} stocks={result.data ?? []} initialQuery={query} />
    <Link className="control" href={query ? "/discover?q="+encodeURIComponent(query) : "/discover"}>Search US listings</Link>
  </div>;
  return <div className="space-y-4">
    {query ? <><h1 className="font-semibold">Research search</h1>{filters}</> : <>
      <FullResearchShortlist sessionOpen={marketSessionOpen(new Date())}/>
      <details className="panel terminal-content-card"><summary>Search and filter research</summary>{filters}</details>
    </>}
  </div>;
}
