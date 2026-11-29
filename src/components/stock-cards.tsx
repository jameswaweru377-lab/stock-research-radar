import Link from "next/link";
import { CompanyLogo } from "./company-logo";
import { WatchlistButton } from "./watchlist-button";
import { SourceBadge } from "./source-badge";
import { percent, usd } from "@/lib/data/format";
import type { StockSummary, DataResult } from "@/lib/data/types";
import styles from "./stock-cards.module.css";

function Metric({ title, result, format }: { title: string; result: DataResult<number>; format: (value: number | null) => string }) {
  return <div className={styles.metric}>
    <dt className="muted text-xs">{title}</dt>
    <dd className="font-semibold tabular-nums">{result.data === null ? <SourceBadge {...result} /> : <>{format(result.data)} <SourceBadge {...result} /></>}</dd>
    {result.asOf && <dd className="muted text-xs">{result.adjustmentMethod === "split" ? "US session: " + result.asOf : new Date(result.asOf).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "short", timeStyle: "short" }) + " UTC"}</dd>}
  </div>;
}

export function StockCards({ stocks }: { stocks: StockSummary[] }) {
  if (!stocks.length) return <p className="panel p-6" role="status">No research names match these filters.</p>;
  return <ul className={styles.grid} aria-label="Research company cards">
    {stocks.map(stock => <li key={stock.symbol} className={`panel ${styles.card}`}>
      <div className={styles.heading}><span className={styles.symbol}><CompanyLogo symbol={stock.symbol} size={28}/> {stock.symbol}</span><span className="badge">Research profile</span></div>
      <div><Link className={styles.name} href={`/stocks/${stock.symbol}`}>{stock.name} <span aria-hidden="true">↗</span></Link><p className="muted text-sm">{stock.sector} · {stock.industry}</p></div>
      <dl className={styles.metrics}>
        <Metric title="Latest trade · USD" result={stock.price} format={usd} />
        <Metric title="1-year return" result={stock.return1y} format={percent} />
      </dl>
      <div className={styles.footer}><Link className="control text-sm" href={`/stocks/${stock.symbol}`}>Open research</Link><WatchlistButton symbol={stock.symbol} compact /></div>
    </li>)}
  </ul>;
}
