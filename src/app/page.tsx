import Link from "next/link";
import { getStockProvider } from "@/lib/data/provider";
import { SourceBadge } from "@/components/source-badge";

export default async function Home() {
  const result = await getStockProvider().listStocks();
  const stocks = result.data ?? [];
  return (
    <div className="space-y-8">
      <section className="overflow-hidden rounded-2xl border border-[#30455e] bg-[#162437] p-6 text-white sm:p-12">
        <p className="text-sm font-bold tracking-[.13em] text-[#87e5cb] uppercase">US equity research</p>
        <h1 className="mt-4 max-w-3xl text-4xl leading-tight font-semibold tracking-tight sm:text-6xl">Stock Research Radar</h1>
        <p className="mt-4 max-w-2xl text-lg text-[#c7d6e8]">Screen research names, explore company risks and keep track of what you want to investigate next.</p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link className="action" href="/screener">Open screener</Link>
          <Link className="rounded-lg border border-[#607894] px-4 py-3 font-medium hover:bg-[#263b54]" href="/watchlist">View watchlist</Link>
        </div>
      </section>
      <section aria-label="Coverage at a glance" className="grid gap-3 sm:grid-cols-3">
        {[
          ["Research universe", `${stocks.length} companies`, "Hand-curated demonstration profiles"],
          ["Market status and prices", "Unavailable", "No approved market feed connected"],
          ["Issuer financials", "Unavailable", "EDGAR ingestion pending"],
        ].map(([title, value, note]) => (
          <div className="panel p-5" key={title}><p className="muted text-sm">{title}</p><p className="mt-2 text-xl font-bold">{value}</p><p className="muted mt-1 text-sm">{note}</p></div>
        ))}
      </section>
      <section aria-labelledby="featured" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="featured" className="text-2xl font-semibold">Featured research</h2>
          <SourceBadge status={result.status} source={result.source} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {stocks.slice(0, 3).map(stock => (
            <Link key={stock.symbol} href={`/stocks/${stock.symbol}`} className="panel block p-5 hover:border-[var(--accent)]">
              <span className="eyebrow">{stock.symbol}</span><span className="mt-2 block font-semibold">{stock.name}</span><span className="muted mt-1 block text-sm">{stock.industry}</span>
            </Link>
          ))}
        </div>
        <Link href="/data-coverage" className="font-semibold underline">See the data coverage matrix</Link>
      </section>
    </div>
  );
}
