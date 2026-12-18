import Link from "next/link";
import { CompanyLogo } from "./company-logo";
import type { MarketDiscoveryResult } from "../lib/studio/market-discovery";

const count = (value: number | null) => value === null ? "Unavailable" : value.toLocaleString("en-US");
const change = (value: number | null, suffix = "%") => value === null ? "Unavailable" : `${value > 0 ? "+" : ""}${value.toFixed(2)}${suffix}`;
const price = (value: number | null) => value === null ? "Unavailable" : value.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });

export function MarketDiscovery({ result, page = 1 }: { result: MarketDiscoveryResult; page?: number }) {
  const { coverage } = result;
  const pageSize = 100;
  const pages = Math.max(1, Math.ceil(result.rows.length / pageSize));
  const currentPage = Math.min(pages, Math.max(1, Number.isSafeInteger(page) ? page : 1));
  const offset = (currentPage - 1) * pageSize;
  const visibleRows = result.rows.slice(offset, offset + pageSize);
  const stats = [
    { label: "SEC catalog associations", value: count(coverage.catalogAssociations) },
    { label: "Eligible listings (excluding SPY)", value: count(coverage.eligibleAssociations) },
    { label: "Listings scanned", value: count(coverage.sampled) },
    { label: "Comparable price moves", value: count(coverage.aligned) },
    { label: "Listings without comparable prices", value: count(coverage.unavailable) },
  ];
  return <div className="space-y-5">
    <section className="panel p-5 space-y-3" aria-labelledby="discovery-coverage">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="discovery-coverage" className="font-semibold text-lg">Automation summary · Daily coverage</h2>
        <span className="badge" data-status={result.status === "partial" ? "delayed" : result.status}>{result.status === "ok" ? "Comparable coverage" : result.status === "partial" ? `Partial · ${count(coverage.aligned)} of ${count(coverage.aligned + coverage.unavailable)} priced` : "Unavailable"}</span>
      </div>
      <dl className="studio-stat-grid">
        {stats.map(({label, value}) => <div key={label}>
          <dt className="muted text-xs">{label}</dt><dd className="font-semibold text-xl tabular-nums">{value}</dd>
        </div>)}
      </dl>
      <p className="muted text-sm">Every eligible SEC-listed association is included in each daily scan, with no rotating subset. Missing or unverified tickers remain visible as unavailable.</p>
      <p className="muted text-sm">{coverage.referenceGroups} of {coverage.requestedGroups} provider groups have agreeing SPY observations; {coverage.failedGroups} groups could not be validated.</p>
      <p className="muted text-sm">A listing association is not verified as common shares, an active listing or a security you can buy. Prices are joined by symbol only; current provider-to-issuer identity has not been verified. The SEC catalog includes other security types. Deeper research uses weekly and monthly relative performance, sustained trends, recoveries and a rotating exploration cohort.</p>
    </section>
    <div className="studio-grid" data-layout="main-aside"><section className="panel studio-card" aria-labelledby="market-discovery-reference">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 id="market-discovery-reference" className="font-semibold text-lg">Market comparison</h2><p className="muted text-sm">SPY (an S&amp;P 500 ETF) is a market reference, not an investment ranking.</p></div>
        <div className="text-right"><p className="muted text-xs">SPY price change</p><p className="font-semibold text-xl tabular-nums">{change(result.benchmarkReturn)}</p></div>
      </div>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div><dt className="muted text-xs">Scan date (New York)</dt><dd>{result.sampleDate}</dd></div>
        <div><dt className="muted text-xs">Latest comparable session</dt><dd>{result.asOf ?? "Unavailable"}</dd></div>
        <div><dt className="muted text-xs">Previous comparable session</dt><dd>{result.previousSession ?? "Unavailable"}</dd></div>
        <div><dt className="muted text-xs">Last observed SPY session</dt><dd>{result.lastObservedSession ?? "Unavailable"}</dd></div>
        <div><dt className="muted text-xs">SPY age at scan (calendar days)</dt><dd>{count(result.ageDays)}</dd></div>
        <div><dt className="muted text-xs">Latest parsed provider response (UTC)</dt><dd className="break-words">{result.retrievedAt ?? "Unavailable"}</dd></div>
        <div><dt className="muted text-xs">Price source</dt><dd>{result.source}</dd></div>
        <div><dt className="muted text-xs">Catalog source</dt><dd><a className="underline" href={result.catalogSourceUrl} target="_blank" rel="noreferrer">{result.catalogSource}</a></dd></div>
        <div><dt className="muted text-xs">Catalog retrieved (UTC)</dt><dd className="break-words">{result.catalogRetrievedAt ?? "Unavailable"}</dd></div>
      </dl>
      {result.reason && <p className="rounded-lg bg-[var(--surface)] p-3 text-sm" role="status">{result.reason}</p>}
      <p className="muted text-sm">Uses split-adjusted historical consolidated SIP closing prices in US dollars, with no dividends. This is not real-time data. The current New York date is deliberately excluded, even after close. The two observed SPY dates are not a verified consecutive exchange-session calendar. Missing reference days, including holidays, can make the comparison unavailable.</p>
    </section>
    <aside className="panel studio-card"><h2 className="font-semibold">Scan scope</h2><p className="studio-callout">Daily scan of the full supported SEC catalog. This is a price-observation screen, not a score or a buy recommendation.</p><p className="studio-meta">Observations can be unavailable due to missing or incompatible SIP data. Deeper financial and news research is bounded to selected candidates.</p><Link href="/screener" className="studio-link">Open company research →</Link><Link href="/discover" className="studio-link">Search SEC directory →</Link></aside></div>
    <section className="panel overflow-hidden" aria-labelledby="market-discovery-moves">
      <div className="p-5 space-y-1">
        <h2 id="market-discovery-moves" className="font-semibold text-lg">Observed price movements</h2>
        <p className="muted text-sm">Sorted by percentage price change between the two displayed SPY dates, with unavailable rows last. Difference versus SPY means the price change of the security minus the price change of SPY, in percentage points. A rise alone does not establish a good investment.</p>
      </div>
      {result.rows.length ? <div role="region" aria-label="Observed price movement table, scroll horizontally for more columns" tabIndex={0} className="overflow-x-auto">
        <table className="data-table">
          <caption className="sr-only">Price movements in the daily catalog scan, not an investment ranking</caption>
          <thead><tr><th scope="col">Ticker / issuer association</th><th scope="col">Exchange</th><th scope="col">Latest close</th><th scope="col" aria-sort="descending">Price change</th><th scope="col">Difference vs SPY</th><th scope="col">1W vs SPY</th><th scope="col">1M vs SPY</th><th scope="col">Data status</th></tr></thead>
          <tbody>{visibleRows.map(row => <tr key={row.symbol}>
            <th scope="row" className="max-w-80"><Link href={`/stocks/${encodeURIComponent(row.symbol)}`} className="font-semibold underline text-[var(--accent)]"><CompanyLogo symbol={row.symbol} size={23}/> {row.symbol}</Link><p className="muted text-xs font-normal break-words">{row.name}</p></th>
            <td>{row.exchange}</td><td className="whitespace-nowrap">{price(row.latestClose)}</td><td className="whitespace-nowrap font-semibold">{change(row.returnPercent)}</td><td className="whitespace-nowrap">{change(row.relativePercentPoints, " pp")}</td><td>{change(row.trend?.weekRelative??null," pp")}</td><td>{change(row.trend?.monthRelative??null," pp")}</td>
            <td><span className="badge" data-status={row.status}>{row.status === "ok" ? "Aligned" : "Unavailable"}</span>{row.reason && <p className="muted text-xs mt-1">{row.reason}</p>}{row.retrievedAt && <p className="muted text-xs mt-1">Retrieved {row.retrievedAt}</p>}</td>
          </tr>)}</tbody>
        </table>
      </div> : <div className="p-5 muted text-sm">No comparable scan is available to display.</div>}
      {result.rows.length > 0 && <nav aria-label="Market discovery pages" className="flex flex-wrap items-center justify-between gap-3 p-4 border-t border-[var(--line)]">
        <span className="muted text-sm">{offset + 1}–{Math.min(offset + pageSize, result.rows.length)} of {result.rows.length} listings</span>
        <div className="flex items-center gap-2">{currentPage > 1 && <Link className="control" prefetch={false} href={`/market-discovery?page=${currentPage - 1}`}>Previous</Link>}<span className="muted text-sm">Page {currentPage} of {pages}</span>{currentPage < pages && <Link className="control" prefetch={false} href={`/market-discovery?page=${currentPage + 1}`}>Next</Link>}</div>
      </nav>}
    </section>
    <section className="panel p-5 space-y-2">
      <h2 className="font-semibold">Explore a company further</h2>
      <p className="muted text-sm">Price movements are observations, not financial health, valuation, news or risk assessments. Before investigating an association further, establish its security type, liquidity and issuer evidence.</p>
      <div className="flex flex-wrap gap-2"><Link className="control" href="/discover">Search SEC catalog</Link><Link className="control" href="/screener">Tracked company research</Link><Link className="control" href="/data-coverage">Data sources and limitations</Link></div>
    </section>
  </div>;
}
