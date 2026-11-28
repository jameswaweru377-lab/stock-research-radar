import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SourceBadge } from "@/components/source-badge";
import { WatchlistButton } from "@/components/watchlist-button";
import { getStockProvider } from "@/lib/data/provider";

type Props = { params: Promise<{ symbol: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { symbol } = await params;
  return { title: (await getStockProvider().getStock(symbol)).data?.symbol ?? "Company unavailable" };
}

const sections = [
  ["performance", "Price and performance", "Current prices, adjusted history and performance windows are unavailable. An approved price source is required."],
  ["financials", "Financials", "Income statements, balance sheets, cash flow and valuation metrics are unavailable. EDGAR ingestion is pending."],
  ["technicals", "Technical indicators", "Moving averages, RSI and other indicators require a reliable historical price series."],
  ["dilution", "Ownership and dilution", "Shares outstanding, ownership and issuance checks are unavailable. Review the issuer’s latest filings."],
  ["catalysts", "Catalysts and filings", "No upcoming events or filing dates have been verified for this profile."],
] as const;

export default async function StockPage({ params }: Props) {
  const { symbol } = await params;
  const result = await getStockProvider().getStock(symbol);
  const stock = result.data;
  if (!stock) notFound();
  const secUrl = new URL("https://www.sec.gov/edgar/search/");
  secUrl.hash = `/q=${new URLSearchParams({ q: `"${stock.name}"` }).toString()}`;

  return (
    <article className="space-y-6">
      <Link href="/screener" className="text-sm font-semibold underline">Back to screener</Link>
      <header className="panel space-y-3 p-5 sm:p-7">
        <p className="eyebrow">{stock.symbol} · {stock.sector}</p>
        <h1 className="text-4xl font-semibold tracking-tight">{stock.name}</h1>
        <p className="muted">{stock.industry} · Bundled research profile <SourceBadge status={result.status} source={result.source} /></p>
        <WatchlistButton symbol={stock.symbol} />
      </header>
      <nav aria-label="Company sections" className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium">
        <a href="#risks" className="underline">Research and risks</a>
        {sections.map(([id, label]) => <a key={id} href={`#${id}`} className="underline">{label}</a>)}
      </nav>
      <section id="risks" className="panel space-y-3 p-5">
        <h2 className="text-2xl font-semibold">Research and risks</h2>
        <p>{stock.question}</p><p className="muted">{stock.risk}</p>
        <p className="muted text-sm">Research score unavailable. A score requires verified metrics and adequate coverage.</p>
      </section>
      <div className="grid gap-4 sm:grid-cols-2">
        {sections.map(([id, title, description]) => (
          <section id={id} key={id} className="panel space-y-2 p-5">
            <h2 className="text-xl font-semibold">{title}</h2>
            <SourceBadge status="unavailable" source={id === "financials" ? "SEC EDGAR integration pending" : "No configured feed"} />
            <p className="muted">{description}</p>
          </section>
        ))}
      </div>
      <section className="panel p-5">
        <h2 className="text-xl font-semibold">Official source</h2>
        <a href={secUrl.href} className="mt-2 inline-block underline">Search SEC EDGAR filings for {stock.name}</a>
      </section>
    </article>
  );
}
