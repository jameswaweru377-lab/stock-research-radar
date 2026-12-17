"use client";

import {companyName} from "../lib/market/company-name";
import Link from "next/link";
import { useCurrency } from "./currency";
import { CompanyLogo } from "./company-logo";
import type { StockSummary } from "../lib/data/types";
import type { CompanyResearch, StudioSnapshot } from "../lib/studio/types";
import { researchPriority } from "../lib/studio/workspace-evidence";
import {formatSessionChange} from "../lib/market/display-session-change";
import {useSessionQuoteReading} from "./use-session-quotes";
import { percent, usd } from "../lib/data/format";
import { WatchlistButton } from "./watchlist-button";
import { WorkspaceChart } from "./workspace-chart";

export type EvidenceReading = { snapshot: StudioSnapshot | null; state: "loading" | "ready" | "unavailable"; checkedAt: number };
export type EvidenceFilter = "all" | "assessed" | "review" | "incomplete";
function researchState(company: CompanyResearch | undefined, score: number | null): EvidenceFilter {
  return company?.status === "under-review" ? "review" : score !== null ? "assessed" : "incomplete";
}
const stateLabels = { all: "All evidence", assessed: "Evidence assessed", review: "Under review", incomplete: "Evidence incomplete" };
export function evidenceRows(stocks: StockSummary[], reading: EvidenceReading, filter: EvidenceFilter = "all", rankFirst = false) {
  const companies = new Map(reading.snapshot?.companies.map(company => [company.symbol, company]));
  const rows = stocks.map(stock => {
    const company = companies.get(stock.symbol);
    const score = researchPriority(company, reading.snapshot, reading.checkedAt);
    return { stock, company, score, status: researchState(company, score) };
  }).filter(row => filter === "all" || row.status === filter);
  if (rankFirst) rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  return rows;
}
export function EvidenceSummary({ stocks, reading, title }: { stocks: StockSummary[]; reading: EvidenceReading; title: string }) {
  const rows = evidenceRows(stocks, reading);
  return <section className="panel studio-card" aria-label={title}>
    <div className="studio-card-title"><h2>{title}</h2><span className="studio-chip" data-tone={reading.state === "ready" ? "info" : "warning"}>{reading.state === "loading" ? "Checking evidence" : reading.state === "ready" ? "Source checked" : "Evidence unavailable"}</span></div>
    <p className="muted text-sm">{reading.state === "ready" ? "Based on the latest bounded research snapshot. Scores are research priorities, not predictions or buy signals." : "Research priority stays unavailable while the required evidence is being checked."}</p>
    <dl className="studio-stat-grid">
      <div><dt>Tracked profiles</dt><dd>{stocks.length}</dd></div>
      <div><dt>Evidence assessed</dt><dd>{reading.state === "ready" ? rows.filter(row => row.status === "assessed").length : "—"}</dd></div>
      <div><dt>Under review</dt><dd>{reading.state === "ready" ? rows.filter(row => row.status === "review").length : "—"}</dd></div>
      <div><dt>Incomplete evidence</dt><dd>{reading.state === "ready" ? rows.filter(row => row.status === "incomplete").length : "—"}</dd></div>
    </dl>
    <p className="studio-meta">Research snapshot: {reading.snapshot ? new Date(reading.snapshot.generatedAt).toLocaleString("en-KE", {timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"}) + " EAT" : "Unavailable"} · SEC EDGAR, Alpaca IEX and configured news evidence.</p>
  </section>;
}
export function ResearchEvidenceTable({ stocks, reading, filter="all", rankFirst=false, saved=false }: { stocks: StockSummary[]; reading: EvidenceReading; filter?: EvidenceFilter; rankFirst?: boolean; saved?: boolean }) {
  const rows = evidenceRows(stocks, reading, filter, rankFirst);
  const {currency, format} = useCurrency();
  const {candleChanges}=useSessionQuoteReading(saved ? rows.map(row=>row.stock.symbol) : []);
  if (!rows.length) return <p className="panel studio-card" role="status">No companies match these filters.</p>;
  // A column with nothing to say for any company is left out rather than filled with "Unassessed".
  const scored=rows.some(row=>row.score!==null||row.status==="review"), assessed=(value:string|undefined)=>!!value&&value!=="Unassessed";
  const healthy=rows.some(row=>assessed(row.company?.fundamentals.financialHealth)), valued=rows.some(row=>assessed(row.company?.fundamentals.valuation));
  const when=(at:string)=>new Date(at).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"})+" EAT";
  return <div className="panel studio-scroll" tabIndex={0} role="region" aria-label={saved ? "Saved company evidence" : "Company research evidence"} data-saved={saved || undefined}>
    <table className="data-table studio-evidence-table">
      <thead><tr>{["Company", ...(scored?["Priority"]:[]), saved ? `Price (${currency})` : "Price (USD)", ...(saved?["Today"]:[]), "1 year", ...(healthy?["Financial health"]:[]), ...(valued?["Valuation"]:[]), "Evidence", "Watchlist"].map(label => <th key={label} scope="col" className={label==="Priority"?"studio-priority":undefined}>{label}</th>)}</tr></thead>
      <tbody>{rows.map(({ stock, company, score, status }) => {
        const p = company?.performance;
        const returnEvidence = stock.return1y.data !== null ? stock.return1y : null;
        const change = returnEvidence?.data ?? p?.returns["1y"] ?? null;
        const returnStatus = returnEvidence?.status ?? p?.status;
        const quote = stock.price.data !== null ? stock.price : null;
        const f = company?.fundamentals;
        const candle=candleChanges[stock.symbol];
        const price = candle?.close ?? quote?.data ?? p?.latestClose ?? null;
        const source = candle ? (candle.feed==="IEX"?"IEX candle":"15-min delayed SIP candle")+" · "+when(candle.asOf) : quote ? quote.source+" · "+(quote.asOf ? when(quote.asOf) : "date unavailable") : p?.asOf ? "Daily close · "+p.asOf : "No completed close";
        const stale = (quote?.status ?? p?.status) === "stale";
        return <tr key={stock.symbol}>
          <th scope="row"><div className="studio-company-name"><CompanyLogo symbol={stock.symbol} size={24}/><div><Link href={"/stocks/" + stock.symbol} className="studio-link">{stock.symbol}</Link><strong title={stock.name}>{companyName(stock.name)}</strong><p>{stock.industry}</p></div></div></th>
          {scored&&<td className="studio-priority"><span className="studio-chip" data-tone={score !== null ? "positive" : status === "review" ? "warning" : undefined}>{score !== null ? Math.round(score) + " / 100" : status === "review" ? "Paused" : "Not scored"}</span></td>}
          <td title={source}><span className="studio-numeric">{saved && price !== null ? format(price) : usd(price)}</span>{stale&&<p className="studio-meta">Old price</p>}</td>
          {saved&&<td className="studio-numeric" title={candle?undefined:"No current-session price"} data-tone={candle ? candle.percent>0?"positive":candle.percent<0?"negative":undefined : undefined}>{candle?formatSessionChange(candle.percent):"—"}</td>}
          <td title={(returnStatus === "stale" ? "Stale · " : "")+"Split-adjusted · "+(returnEvidence?.asOf ?? p?.asOf ?? "No session")}><div className="studio-year"><span className="studio-numeric" data-tone={returnStatus === "ok" && change !== null ? change > 0 ? "positive" : change < 0 ? "negative" : undefined : undefined}>{percent(change)}</span>{p && <WorkspaceChart spark label={stock.symbol + " dated closes"} points={p.points.map(point => ({ date: point.date, value: point.close }))}/>}</div></td>
          {healthy&&<td><span className="studio-chip" data-tone={f?.financialHealth === "Strong" || f?.financialHealth === "Healthy" ? "positive" : f?.financialHealth === "Weak" ? "negative" : f?.financialHealth === "Mixed" ? "warning" : undefined}>{f?.financialHealth ?? "Unassessed"}</span></td>}
          {valued&&<td><span className="studio-chip">{f?.valuation ?? "Unassessed"}</span></td>}
          <td><details className="studio-why"><summary><span className="studio-chip" data-tone={status === "assessed" ? "positive" : status === "review" ? "warning" : undefined}>{stateLabels[status]}</span></summary><p className="text-xs mt-1">{company?.cautions[0] ?? company?.reasons[0] ?? "Awaiting validated data."}</p></details></td>
          <td><WatchlistButton symbol={stock.symbol} compact/></td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
export function ResearchFocus({ reading }: { reading: EvidenceReading }) {
  return <aside className="panel studio-card">
    <h2 className="font-semibold">Research focus</h2>
    <div className="studio-callout"><strong>What the score means</strong><p>Higher research priority means more favorable evidence within the covered universe. It does not measure probability of profit.</p></div>
    <h3 className="font-semibold">Why a company is selected</h3>
    <ul className="text-sm list-disc pl-5 space-y-1"><li>Reported financial quality and growth.</li><li>Valuation and comparable price evidence.</li><li>Recent developments and possible risks.</li></ul>
    <h3 className="font-semibold">What needs review</h3>
    <p className="text-sm muted">A material news event, missing financials or invalid pricing can pause a ranking. Data gaps are not counted as zero.</p>
    {reading.snapshot && <p className="studio-meta">Review the timestamped observations and underlying sources for each company.</p>}
    <Link className="studio-link" href="/data-coverage">Check data coverage →</Link>
    <Link className="studio-link" href="/market-discovery" prefetch={false}>Broader daily price screen →</Link>
  </aside>;
}
export function WatchlistNews({ stocks, reading }: { stocks: StockSummary[]; reading: EvidenceReading }) {
  const symbols = new Set(stocks.map(stock => stock.symbol));
  const news = reading.snapshot?.news;
  const items = news?.status === "ok" ? news.items.filter(item => item.symbols.some(symbol => symbols.has(symbol))).slice(0, 5) : [];
  const reviews = evidenceRows(stocks, reading).filter(row => row.status === "review");
  return <aside className="studio-stack">
    <section className="panel studio-card"><div className="studio-card-title"><h2>Latest developments</h2></div>
      {items.length ? <ul className="studio-news-list">{items.map(item => <li key={item.id}><span className="studio-chip" data-tone={item.material ? "warning" : "info"}>{item.category}</span><h3>{item.headline}</h3><p>{item.source} · {new Date(item.publishedAt).toLocaleDateString("en-KE",{timeZone:"Africa/Nairobi"})}</p><p>{item.symbols.join(", ")}</p></li>)}</ul> : <p className="studio-empty">{news?.status === "ok" ? "No matching items in the checked news window." : "News coverage unavailable or still loading."}</p>}
      <Link href="/developments" className="studio-link">View all developments →</Link>
    </section>
    <section className="panel studio-card"><h2 className="font-semibold">Needs review</h2>{reviews.length ? <ul className="studio-news-list">{reviews.map(({stock,company}) => <li key={stock.symbol}><Link href={"/stocks/"+stock.symbol} className="studio-link">{stock.symbol} · {stock.name}</Link><p>{company?.cautions[0] ?? "Material development to verify."}</p></li>)}</ul> : <p className="studio-meta">{reading.state === "ready" ? "No flagged profiles in the checked snapshot. Coverage may be incomplete." : "Review status unavailable."}</p>}</section>
  </aside>;
}
