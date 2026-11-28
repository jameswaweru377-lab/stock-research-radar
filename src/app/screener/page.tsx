import Link from "next/link";
import type { Metadata } from "next";
import { ScreenerFilters } from "@/components/screener-filters";
import { SourceBadge } from "@/components/source-badge";
import { getStockProvider } from "@/lib/data/provider";

export const metadata: Metadata = { title: "Screener" };

export default async function ScreenerPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.slice(0, 80) : "";
  const result = await getStockProvider().listStocks();

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <p className="eyebrow">Discover · Research universe</p>
        <div className="flex flex-wrap items-center gap-3"><h1 className="text-4xl font-semibold tracking-tight">US stock screener</h1><SourceBadge status={result.status} source={result.source} /></div>
        <p className="muted">Explore the bundled research profiles by symbol, company or sector. Eligible IEX trade quotes and completed split-adjusted daily returns load automatically when available. This is a bounded research universe, not a market-wide screener.</p>
      <Link className="control inline-flex items-center" href={query ? "/discover?q="+encodeURIComponent(query) : "/discover"}>Search the wider SEC-listed directory</Link>
      </header>
      <ScreenerFilters key={query} stocks={result.data ?? []} initialQuery={query} />
    </div>
  );
}
