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
        <p className="muted">Search any US company registered with the SEC by symbol or name — this is not limited to a hand-picked shortlist. The table below starts with a rotating sample; type to search the full company list. IEX quote coverage is conditional on the configured provider. Verified return history and market-wide coverage are not yet available.</p>
      </header>
      <ScreenerFilters key={query} stocks={result.data ?? []} initialQuery={query} />
    </div>
  );
}
