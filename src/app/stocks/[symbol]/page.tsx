import { CurrencyAmount } from "@/components/currency";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { parseDiscoverySymbol } from "@/lib/sec/discovery-catalog";
import { getActiveCandidate } from "@/lib/studio/daily-research.server";
import { discoveryProfile } from "@/lib/studio/research-candidates";
import type { SecResearchResult } from "@/lib/sec/service";
import { SourceBadge } from "@/components/source-badge";
import { StockDetailWorkspace } from "@/components/stock-detail-workspace";
import { IssuerEventsPanel, OwnershipPanel } from "@/components/issuer-events";
import { BankAnalysisPanel, FilingDiligencePanel } from "@/components/bank-analysis";
import { getStockProvider } from "@/lib/data/provider";
import { getSecResearch } from "@/lib/sec/service";

type Props = { params: Promise<{ symbol: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { symbol } = await params;
  return { title: parseDiscoverySymbol(symbol) ?? "Company unavailable" };
}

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
  const normalized = parseDiscoverySymbol(symbol);
  if (!normalized) notFound();
  const active = result.data ? null : await getActiveCandidate(normalized);
  if (!result.data && !active) redirect("/discover/" + encodeURIComponent(normalized));
  const rawSec = await getSecResearch(result.data?.symbol ?? normalized);
  const sec:SecResearchResult = active && rawSec.status==="ok" && (rawSec.cik!==active.candidate.cik || rawSec.symbol!==normalized)
    ? {status:"unavailable",reason:"SEC issuer identity did not agree with the discovery association."} : rawSec;
  const stock = result.data ?? {
    ...discoveryProfile(active!.candidate,active!.pool,sec),
    question:"What do current financial statements, business results and comparable market evidence support?",
    risk:"Review the original issuer filings, liquidity, security type, valuation and recent material events. Daily discovery is not a trade recommendation.",
  };
  const profileSource = active ? "SEC daily discovery association" : result.source;
  const secUrl = new URL("https://www.sec.gov/edgar/search/");
  secUrl.hash = "/q=" + encodeURIComponent('"' + stock.name + '"');
  const financialMetrics = [
    ["revenue", "Revenue"], ["grossProfit", "Gross profit"], ["operatingIncome", "Operating income"],
    ["netIncome", "Net income"], ["totalAssets", "Total assets"], ["totalLiabilities", "Total liabilities"],
    ["cashAndEquivalents", "Cash and equivalents"], ["operatingCashFlow", "Operating cash flow"],
    ["capitalExpenditures", "Capital expenditures"],
  ] as const;

  const reported = ([["revenue", "Revenue"], ["netIncome", "Net income"]] as const).map(([key, label]) => {
    const fact = sec.status === "ok" ? sec.history[key]?.find(f => f.unit === "USD" && f.start && (Date.parse(f.end) - Date.parse(f.start)) / 86400000 >= 300 && (Date.parse(f.end) - Date.parse(f.start)) / 86400000 <= 400) : undefined;
    return { label, value: fact ? money(fact.value, fact.unit) : "Unavailable", amount: fact?.value ?? null, unit: fact?.unit ?? null, date: fact?.end ?? null };
  });
  const financials = <>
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
                    <td>{fact ? <CurrencyAmount value={fact.value} unit={fact.unit}/> : <span className="muted">Not reported</span>}</td>
                    <td>{fact?.end ?? "—"}</td><td>{fact ? <a className="underline" href={fact.sourceUrl} target="_blank" rel="noreferrer">{fact.form} · {fact.filed}</a> : "—"}</td>
                  </tr>;
                })}</tbody>
              </table>
            </div>

          </>
        )}
      </section>

      {/^(financials)$/i.test(stock.sector) && /bank/i.test(stock.industry) && <BankAnalysisPanel symbol={stock.symbol} sec={sec} />}
      <FilingDiligencePanel sector={stock.sector} industry={stock.industry} sec={sec} />
  </>;
  const filings = <>
    <section className="panel space-y-4 p-5">
      <h2 className="text-xl font-semibold">Company filings</h2>
      {sec.status === "ok" ? (
            <div className="space-y-2">
              <h3 className="font-semibold">Recent annual and quarterly filings</h3>
              {sec.filings.length ? <ul className="grid gap-2 sm:grid-cols-2">
                {sec.filings.map(filing => <li key={filing.accession} className="rounded-lg border border-[var(--line)] p-3 text-sm">
                  <a className="font-semibold underline" href={filing.url} target="_blank" rel="noreferrer">{filing.form} · filed {filing.filed}</a>
                  <p className="muted">{filing.description ?? "SEC filing"}{filing.reportDate ? " · Period " + filing.reportDate : ""}</p>
                </li>)}
              </ul> : <p className="muted text-sm">No recent periodic filings returned.</p>}
            </div>
      ) : <p className="muted text-sm" role="status">{sec.reason}</p>}
      <a href={secUrl.href} className="inline-block underline" target="_blank" rel="noreferrer">Search SEC EDGAR filings for {stock.name}</a>
    </section>
    <IssuerEventsPanel symbol={stock.symbol} evidence={sec.status === "ok" ? sec.events : undefined} />
  </>;
  const ownership = <OwnershipPanel evidence={sec.status === "ok" ? sec.ownership : undefined} />;
  return <StockDetailWorkspace key={stock.symbol}
    stock={{ symbol: stock.symbol, name: stock.name, sector: stock.sector, industry: stock.industry, question: stock.question, risk: stock.risk }}
    profileSource={profileSource} reported={reported} financials={financials} filings={filings} ownership={ownership}/>;
}
