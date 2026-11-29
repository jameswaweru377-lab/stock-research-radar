import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SourceBadge } from "@/components/source-badge";
import { WatchlistButton } from "@/components/watchlist-button";
import { StockPerformance } from "@/components/stock-performance";
import { IssuerEventsPanel, OwnershipPanel } from "@/components/issuer-events";
import { BankAnalysisPanel, FilingDiligencePanel } from "@/components/bank-analysis";
import { StockInsight } from "@/components/stock-insight";
import { getStockProvider } from "@/lib/data/provider";
import { getSecResearch } from "@/lib/sec/service";

type Props = { params: Promise<{ symbol: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { symbol } = await params;
  return { title: (await getStockProvider().getStock(symbol)).data?.symbol ?? "Company unavailable" };
}

const sections = [
  ["dilution", "Ownership and dilution"],
  ["catalysts", "Catalysts and filings"],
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
    <article className="studio-stack">
      <Link href="/screener" className="text-sm font-semibold underline">Back to screener</Link>
      <header className="panel studio-card">
        <div className="studio-compact-heading"><p className="eyebrow">{stock.symbol} · {stock.sector}</p><WatchlistButton symbol={stock.symbol} /></div>
        <h1 className="font-semibold tracking-tight">{stock.name}</h1>
        <p className="muted">{stock.industry} · Bundled research profile <SourceBadge status={result.status} source={result.source} /></p>
      </header>
      <nav aria-label="Company sections" className="studio-company-tabs">
        <a href="#risks" className="underline">Research and risks</a>
        <a href="#financials" className="underline">Financials</a>
        <a href="#performance" className="underline">Price and performance</a>
        <a href="#technicals" className="underline">Technical indicators</a>
        {sections.map(([id, label]) => <a key={id} href={`#${id}`} className="underline">{label}</a>)}
      </nav>
      <div className="studio-grid" data-layout="chart-risk">
        <div className="studio-stack"><StockPerformance key={stock.symbol} symbol={stock.symbol} /></div>
      <section id="risks" className="panel studio-card">
        <h2 className="text-2xl font-semibold">Research and risks</h2>
        <p>{stock.question}</p><p className="muted">{stock.risk}</p>
        <StockInsight key={stock.symbol} symbol={stock.symbol} />
      </section></div>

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

      {/^(financials)$/i.test(stock.sector) && /bank/i.test(stock.industry) && <BankAnalysisPanel symbol={stock.symbol} sec={sec} />}
      <FilingDiligencePanel sector={stock.sector} industry={stock.industry} sec={sec} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <OwnershipPanel evidence={sec.status === "ok" ? sec.ownership : undefined} />
        <IssuerEventsPanel symbol={stock.symbol} evidence={sec.status === "ok" ? sec.events : undefined} />
      </div>
      <section className="panel p-5">
        <h2 className="text-xl font-semibold">Official source</h2>
        <a href={secUrl.href} className="mt-2 inline-block underline">Search SEC EDGAR filings for {stock.name}</a>
      </section>
    </article>
  );
}
