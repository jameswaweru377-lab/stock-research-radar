import Link from "next/link";
import { getStockProvider } from "@/lib/data/provider";
import { SourceBadge } from "@/components/source-badge";
import { WatchlistSummary } from "@/components/watchlist-summary";

export default async function Home() {
  const result = await getStockProvider().listStocks();
  const stocks = result.data ?? [];
  const sectors = new Map<string, number>();
  for (const { sector } of stocks) sectors.set(sector, (sectors.get(sector) ?? 0) + 1);
  const distribution = [...sectors].sort(([first, a], [second, b]) => b - a || first.localeCompare(second));
  const maxSector = distribution[0]?.[1] ?? 1;

  return (
    <div className="radar-dashboard space-y-5">
      <section className="radar-hero">
        <div className="radar-art" aria-hidden="true"><span /><span /><span /></div>
        <div className="relative z-10 max-w-xl">
          <p className="radar-kicker">US equities <span aria-hidden="true">/</span> Research overview</p>
          <h1 className="mt-3 text-4xl leading-none font-semibold tracking-tight sm:text-5xl">Stock Research Radar</h1>
          <p className="mt-4 max-w-sm text-base text-[#c0cbe2]">Screen companies, follow your watchlist and see what the data covers.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link className="radar-primary" href="/screener">Open screener</Link>
            <Link className="radar-secondary" href="/watchlist">View watchlist</Link>
          </div>
        </div>
      </section>

      <section aria-label="Research summary" className="grid gap-3 sm:grid-cols-3">
        <div className="panel radar-stat">
          <p className="muted text-sm font-medium">Research universe</p>
          <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums">{stocks.length}</p>
          <p className="muted mt-1.5 text-sm">Bundled company profiles</p>
        </div>
        <WatchlistSummary coveredSymbols={stocks.map(stock => stock.symbol)} />
        <div className="panel radar-stat">
          <p className="muted text-sm font-medium">Market feed</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight">Unavailable</p>
          <Link href="/data-coverage" className="mt-2 inline-block text-sm font-medium underline">Check data coverage</Link>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <section aria-labelledby="featured" className="panel min-w-0">
          <div className="radar-panel-header">
            <div>
              <h2 id="featured" className="text-xl font-semibold tracking-tight">Featured research</h2>
              <p className="muted mt-1 text-sm">Company profiles and research questions</p>
            </div>
            <SourceBadge status={result.status} source={result.source} />
          </div>
          {stocks.length > 0 ? (
            <ul className="radar-list">
              {stocks.slice(0, 4).map(stock => (
                <li key={stock.symbol}>
                  <Link className="radar-stock" href={`/stocks/${stock.symbol}`}>
                    <span className="radar-ticker">{stock.symbol}</span>
                    <span className="min-w-0">
                      <span className="block font-semibold">{stock.name}</span>
                      <span className="muted block text-sm">{stock.industry}</span>
                    </span>
                    <span className="radar-chevron" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="muted px-5 py-4">Company profiles are unavailable.</p>}
          <div className="px-5 pb-4">
            <Link href="/screener" className="text-sm font-semibold underline">Browse all research names</Link>
          </div>
        </section>

        <section aria-labelledby="sectors" className="panel min-w-0">
          <div className="radar-panel-header">
            <div>
              <h2 id="sectors" className="text-xl font-semibold tracking-tight">Research by sector</h2>
              <p className="muted mt-1 text-sm">Company counts in the demo universe</p>
            </div>
          </div>
          {distribution.length > 0 ? (
            <ul className="space-y-4 px-5 pt-1 pb-5">
              {distribution.map(([sector, count]) => (
                <li key={sector}>
                  <div className="mb-1.5 flex justify-between gap-2 text-sm">
                    <span>{sector}</span><span className="font-semibold tabular-nums">{count}</span>
                  </div>
                  <div className="radar-bar" aria-hidden="true"><span style={{ width: `${(count / maxSector) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          ) : <p className="muted px-5 py-4">Sector counts are unavailable.</p>}
        </section>
      </div>

      <section aria-label="Data source status" className="panel flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h2 className="font-semibold">Issuer financials and market data</h2>
          <p className="muted mt-1 text-sm">Quotes, returns and SEC financial figures are unavailable in this release.</p>
        </div>
        <Link href="/data-coverage" className="text-sm font-semibold underline">See the data coverage matrix</Link>
      </section>
    </div>
  );
}
