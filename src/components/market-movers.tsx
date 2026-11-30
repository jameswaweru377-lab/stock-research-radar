import Link from "next/link";
import { CompanyLogo } from "./company-logo";
import type { MarketDiscoveryResult, MarketDiscoveryRow } from "../lib/studio/market-discovery";

const pct = (value: number | null) => value === null ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
const usd = (value: number | null) => value === null ? "—" : value.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const signedClass = (value: number | null) => value === null || value === 0 ? "text-[var(--muted)]" : value > 0 ? "text-emerald-500" : "text-rose-500";

function MoverRow({ row, rank }: { row: MarketDiscoveryRow; rank: number }) {
  return <tr>
    <td className="muted tabular-nums">{rank}</td>
    <th scope="row" className="min-w-44">
      <Link href={`/discover/${encodeURIComponent(row.symbol)}`} className="flex items-center gap-2 no-underline hover:underline">
        <CompanyLogo symbol={row.symbol} size={25}/>
        <span><span className="font-semibold text-[var(--ink)]">{row.symbol}</span><span className="block muted text-xs font-normal">{row.name}</span></span>
      </Link>
    </th>
    <td className="whitespace-nowrap tabular-nums">{usd(row.latestClose)}</td>
    <td className={`whitespace-nowrap font-semibold tabular-nums ${signedClass(row.returnPercent)}`}>{pct(row.returnPercent)}</td>
    <td className={`whitespace-nowrap tabular-nums ${signedClass(row.relativePercentPoints)}`}>{row.relativePercentPoints === null ? "—" : `${row.relativePercentPoints > 0 ? "+" : ""}${row.relativePercentPoints.toFixed(2)} pp`}</td>
    <td className="muted text-xs whitespace-nowrap">{row.exchange || "—"}</td>
  </tr>;
}

export function MarketMovers({ result }: { result: MarketDiscoveryResult }) {
  const valid = result.rows.filter((row) => row.status === "ok" && row.returnPercent !== null)
    .sort((a, b) => Math.abs(b.returnPercent!) - Math.abs(a.returnPercent!) || a.symbol.localeCompare(b.symbol));
  const movers = valid.slice(0, 20);
  const gainers = movers.filter(row => (row.returnPercent ?? 0) > 0).length;
  const losers = movers.length - gainers;
  return <div className="space-y-4">
    <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div className="panel p-3"><p className="muted text-xs">Eligible US listings</p><p className="text-xl font-semibold tabular-nums">{result.coverage.eligibleAssociations?.toLocaleString("en-US") ?? "—"}</p></div>
      <div className="panel p-3"><p className="muted text-xs">Price observations</p><p className="text-xl font-semibold tabular-nums">{result.coverage.aligned.toLocaleString("en-US")}</p></div>
      <div className="panel p-3"><p className="muted text-xs">Gainers in top 20</p><p className="text-xl font-semibold text-emerald-500 tabular-nums">{gainers}</p></div>
      <div className="panel p-3"><p className="muted text-xs">Losers in top 20</p><p className="text-xl font-semibold text-rose-500 tabular-nums">{losers}</p></div>
    </section>

    <section className="panel overflow-hidden" aria-labelledby="movers-table-heading">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div><h2 id="movers-table-heading" className="font-semibold text-lg">Top 20 US market movers</h2><p className="muted text-xs mt-1">Largest absolute daily price changes across the supported SEC listing universe.</p></div>
        <span className="badge" data-status={result.status === "ok" ? "ok" : result.status === "partial" ? "delayed" : "unavailable"}>{result.status === "ok" ? "Data aligned" : result.status === "partial" ? "Partial coverage" : "Data unavailable"}</span>
      </div>
      {movers.length ? <div className="overflow-x-auto">
        <table className="data-table">
          <thead><tr><th scope="col">#</th><th scope="col">Stock</th><th scope="col">Last close</th><th scope="col">Daily change</th><th scope="col">Vs S&amp;P 500</th><th scope="col">Exchange</th></tr></thead>
          <tbody>{movers.map((row, index) => <MoverRow key={row.symbol} row={row} rank={index + 1}/>)}</tbody>
        </table>
      </div> : <div className="p-5 text-sm muted">{result.reason ?? "No verified price movers are available for this scan."}</div>}
      <div className="border-t border-[var(--line)] p-3 muted text-xs flex flex-wrap justify-between gap-2">
        <span>Session: {result.asOf ?? "Unavailable"} · Previous: {result.previousSession ?? "Unavailable"}</span>
        <span>Source: split-adjusted Alpaca SIP daily closes · USD</span>
      </div>
    </section>
    <p className="muted text-xs">This is a daily-close mover list, not an intraday scanner. It does not include verified volume spikes, premarket moves or live catalysts. SEC ticker associations can include securities that are not currently verified as active common-stock listings. Missing data is excluded, never treated as zero.</p>
  </div>;
}
