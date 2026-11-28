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
        <div className="flex flex-wrap items-center gap-3"><h1 className="text-4xl font-semibold tracking-tight">US stock screener</h1><SourceBadge status={result.status} source={result.source} /></div>
        <p className="muted">Screen the bundled research profiles by company or sector. Quotes, returns and market-wide coverage are unavailable.</p>
      </header>
      <ScreenerFilters key={query} stocks={result.data ?? []} initialQuery={query} />
    </div>
  );
}
