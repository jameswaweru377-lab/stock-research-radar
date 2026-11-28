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
    <div className="radar-dashboard">
      <header className="radar-page-heading">
        <div>
          <p className="eyebrow">US equities / Research workspace</p>
          <h1 className="mt-2">Market overview</h1>
          <p className="muted mt-2 max-w-xl text-sm">A focused view of the companies you're researching, with source coverage kept in plain sight.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className="action" href="/screener">Explore screener <span className="ml-2" aria-hidden="true">↗</span></Link>
          <Link className="control text-xs font-semibold" href="/watchlist">My watchlist</Link>
        </div>
      </header>

      <section aria-label="Research summary" className="radar-stat-row">
        <div className="panel radar-stat">
          <span className="radar-stat-icon" aria-hidden="true">◈</span>
          <div className="min-w-0">
            <p className="muted text-xs">Research universe</p>
            <p className="radar-stat-value mt-1">{stocks.length}</p>
            <p className="muted mt-1 text-xs">Company profiles</p>
          </div>
        </div>
        <div className="panel radar-stat">
          <span className="radar-stat-icon" aria-hidden="true">☆</span>
          <div className="min-w-0">
            <WatchlistSummary coveredSymbols={stocks.map(stock => stock.symbol)} />
          </div>
        </div>
        <div className="panel radar-stat">
          <span className="radar-stat-icon" aria-hidden="true">◷</span>
          <div className="min-w-0">
            <p className="muted text-xs">Market data</p>
            <p className="radar-stat-value mt-1 text-base">Not connected</p>
            <p className="muted mt-1 text-xs">Live quotes unavailable</p>
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(17rem,.85fr)]">
        <section aria-labelledby="featured" className="panel min-w-0">
          <div className="radar-panel-header">
            <div>
              <h2 id="featured" className="radar-panel-title">Research queue</h2>
              <p className="muted mt-1 text-xs">Selected companies from the current research universe</p>
            </div>
            <div className="flex items-center gap-2">
              <SourceBadge status={result.status} source={result.source} />
              <Link href="/screener" className="control text-xs font-semibold">View all ↗</Link>
            </div>
          </div>
          {stocks.length > 0 ? (
            <div className="radar-stock-grid">
              {stocks.slice(0, 4).map(stock => (
                <Link key={stock.symbol} href={`/stocks/${stock.symbol}`} className="radar-stock-card">
                  <div className="flex items-center justify-between gap-2">
                    <span className="radar-card-ticker">{stock.symbol}</span>
                    <span className="radar-card-meta">{stock.sector}</span>
                  </div>
                  <div>
                    <p className="radar-card-name">{stock.name}</p>
                    <p className="radar-card-industry mt-1">{stock.industry}</p>
                  </div>
                  <div className="radar-card-footer">
                    <span>Open research profile</span>
                    <span aria-hidden="true">↗</span>
                  </div>
                </Link>
              ))}
            </div>
          ) : <p className="muted px-5 py-4">Company profiles are unavailable.</p>}
        </section>

        <section aria-labelledby="sectors" className="panel min-w-0">
          <div className="radar-panel-header">
            <div>
              <h2 id="sectors" className="radar-panel-title">Universe by sector</h2>
              <p className="muted mt-1 text-xs">Profile distribution · demo universe</p>
            </div>
            <span className="radar-stat-icon" aria-hidden="true">▥</span>
          </div>
          {distribution.length > 0 ? (
            <ul className="space-y-4 px-5 pt-1 pb-5">
              {distribution.map(([sector, count]) => (
                <li key={sector}>
                  <div className="mb-1.5 flex justify-between gap-2 text-xs">
                    <span>{sector}</span><span className="font-semibold tabular-nums">{count}</span>
                  </div>
                  <div className="radar-bar" aria-hidden="true"><span style={{ width: `${(count / maxSector) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          ) : <p className="muted px-5 py-4">Sector counts are unavailable.</p>}
        </section>
      </div>

      <section aria-labelledby="coverage-heading" className="panel radar-coverage-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="coverage-heading" className="radar-panel-title">Data coverage at a glance</h2>
            <p className="muted mt-1 text-xs">Company descriptions are available; market and issuer data are not yet connected.</p>
          </div>
          <Link href="/data-coverage" className="control text-xs font-semibold">Full coverage matrix ↗</Link>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-[var(--surface)] p-3">
            <p className="text-xs font-semibold">Company profiles</p>
            <p className="mt-1 text-sm font-semibold text-[var(--accent)]">Available · Demo</p>
          </div>
          <div className="rounded-xl bg-[var(--surface)] p-3">
            <p className="text-xs font-semibold">Prices and returns</p>
            <p className="mt-1 text-sm font-semibold">Unavailable</p>
          </div>
          <div className="rounded-xl bg-[var(--surface)] p-3">
            <p className="text-xs font-semibold">Financial statements</p>
            <p className="mt-1 text-sm font-semibold">Unavailable</p>
          </div>
        </div>
      </section>

      <p className="muted px-1 text-xs">Research workspace only. No trading or investment execution. Verify all company information against primary sources.</p>
    </div>
  );
}
