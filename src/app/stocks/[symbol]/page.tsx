import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SourceBadge } from "@/components/source-badge";
import { WatchlistButton } from "@/components/watchlist-button";
import { getStockProvider } from "@/lib/data/provider";
import { getSecResearch } from "@/lib/sec/service";

type Props = { params: Promise<{ symbol: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { symbol } = await params;
  return { title: (await getStockProvider().getStock(symbol)).data?.symbol ?? "Company unavailable" };
}

const sections = [
  ["performance", "Price and performance", "Current prices, adjusted history and performance windows are unavailable. An approved price source is required."],
  ["technicals", "Technical indicators", "Moving averages, RSI and other indicators require a reliable historical price series."],
  ["dilution", "Ownership and dilution", "Shares outstanding, ownership and issuance checks are unavailable. Review the issuer’s latest filings."],
  ["catalysts", "Catalysts and filings", "SEC filings are shown below where available; upcoming events are not yet independently verified."],
] as const;

function money(value: number, unit: string): string {
  if (unit !== "USD") return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value) + " " + unit;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }).format(value);
}
function ratioValue(value: number, unit: "percent" | "x"): string {
  return unit === "percent" ? value.toFixed(1) + "%" : value.toFixed(2) + "x";
}

export default async function StockPage({ params }: Props) {
  const { symbol } = await params;
  const result = await getStockProvider().getStock(symbol);
  const stock = result.data;
  if (!stock) notFound();
  const [sec] = await Promise.all([getSecResearch(stock.symbol)]);
  const secUrl = new URL("https://www.sec.gov/edgar/search/");
  secUrl.hash = "/q=" + encodeURIComponent('"' + stock.name + '"');
  const financialMetrics = [
    ["revenue", "Revenue"], ["grossProfit", "Gross profit"], ["operatingIncome", "Operating income"],
    ["netIncome", "Net income"], ["totalAssets", "Total assets"], ["totalLiabilities", "Total liabilities"],
    ["cashAndEquivalents", "Cash and equivalents"], ["operatingCashFlow", "Operating cash flow"],
    ["capitalExpenditures", "Capital expenditures"],
  ] as const;

  return (
    <article className="space-y-6">
      <Link href="/screener" className="text-sm font-semibold underline">Back to screener</Link>
      <header className="panel space-y-3 p-5 sm:p-7">
        <p className="eyebrow">{stock.symbol} · {stock.sector}</p>
        <h1 className="text-4xl font-semibold tracking-tight">{stock.name}</h1>
        <p className="muted">{stock.industry} · {result.status === "demo" ? "Bundled demo profile" : "Research profile"} <SourceBadge status={result.status} source={result.source} /></p>
        <WatchlistButton symbol={stock.symbol} />
      </header>
      <nav aria-label="Company sections" className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium">
        <a href="#risks" className="underline">Research and risks</a>
        <a href="#financials" className="underline">Financials</a>
        {sections.map(([id, label]) => <a key={id} href={`#${id}`} className="underline">{label}</a>)}
      </nav>
      <section id="risks" className="panel space-y-3 p-5">
        <h2 className="text-2xl font-semibold">Research and risks</h2>
        <p>{stock.question}</p><p className="muted">{stock.risk}</p>
        <p className="muted text-sm">Research score unavailable. A score requires verified metrics and adequate coverage.</p>
      </section>

      <section id="financials" className="panel space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-2xl font-semibold">Financial fundamentals</h2><p className="muted text-sm">Reported statements from SEC EDGAR, not live market data.</p></div>
          <SourceBadge status={sec.status === "ok" ? "ok" : "unavailable"} source={sec.status === "ok" ? sec.source : "SEC EDGAR"} />
        </div>
        {sec.status !== "ok" ? (
          <p className="muted text-sm" role="status">{sec.reason}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm muted">
              <span>{sec.company}</span><span>CIK {sec.cik}</span><span>Retrieved {new Date(sec.retrievedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</span>
            </div>
            {sec.ratios.length > 0 && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {sec.ratios.map(ratio => <div key={ratio.metric} className="rounded-xl border border-[var(--line)] p-3">
                <p className="muted text-xs">{ratio.label}</p><p className="text-2xl font-semibold tabular-nums">{ratioValue(ratio.value, ratio.unit)}</p>
                <p className="muted text-xs">{ratio.periodEnd} · {ratio.basis}</p>
              </div>)}
            </div>}
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead><tr><th scope="col">Metric</th><th scope="col">Latest reported value</th><th scope="col">Period ended</th><th scope="col">Filing</th></tr></thead>
                <tbody>{financialMetrics.map(([key, label]) => {
                  const fact = sec.history[key]?.[0];
                  return <tr key={key}><th scope="row" className="font-medium">{label}</th>
                    <td>{fact ? money(fact.value, fact.unit) : <span className="muted">Not reported</span>}</td>
                    <td>{fact?.end ?? "—"}</td><td>{fact ? <a className="underline" href={fact.sourceUrl} target="_blank" rel="noreferrer">{fact.form} · {fact.filed}</a> : "—"}</td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold">Recent annual and quarterly filings</h3>
              {sec.filings.length ? <ul className="grid gap-2 sm:grid-cols-2">
                {sec.filings.map(filing => <li key={filing.accession} className="rounded-lg border border-[var(--line)] p-3 text-sm">
                  <a className="font-semibold underline" href={filing.url} target="_blank" rel="noreferrer">{filing.form} · filed {filing.filed}</a>
                  <p className="muted">{filing.description ?? "SEC filing"}{filing.reportDate ? " · Period " + filing.reportDate : ""}</p>
                </li>)}
              </ul> : <p className="muted text-sm">No recent periodic filings returned.</p>}
            </div>
          </>
        )}
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        {sections.map(([id, title, description]) => (
          <section id={id} key={id} className="panel space-y-2 p-5">
            <h2 className="text-xl font-semibold">{title}</h2>
            <SourceBadge status="unavailable" source={id === "performance" || id === "technicals" ? "No configured market feed" : "Research coverage pending"} />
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
