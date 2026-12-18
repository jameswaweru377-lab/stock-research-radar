"use client";
import Link from "next/link";
import { heatShare } from "../lib/market/heat";
import { shortCompanyName } from "../lib/market/company-name";
import type { SessionQuote } from "../lib/market/session-quote";
import { CompanyLogo } from "./company-logo";
import { useCurrency } from "./currency";
import styles from "./watch-heat.module.css";

const pct = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";
export type HeatStock = { symbol: string; name?: string; quote?: SessionQuote; reason: string | null; note?: string | null };
/** Saved stocks as colour tiles: greener for a bigger rise, redder for a bigger fall. Stocks with news span two columns. */
export function WatchHeat({ stocks }: { stocks: HeatStock[] }) {
  const { format } = useCurrency();
  return <div className={styles.grid} role="list" aria-label="Your saved stocks by move today">{stocks.map(({ symbol, name, quote, reason, note }) => {
    const change = quote?.changePercent;
    return <Link key={symbol} role="listitem" href={"/stocks/" + encodeURIComponent(symbol)} prefetch={false} className={styles.tile} data-tone={change == null || change === 0 ? undefined : change > 0 ? "up" : "down"} data-flag={reason || undefined} style={{ "--share": heatShare(change) } as React.CSSProperties}>
      <span className={styles.top}><b>{symbol}</b><CompanyLogo symbol={symbol} size={28}/></span>
      <span className={styles.name}>{name ? shortCompanyName(name) : "\u00a0"}</span>
      <span className={styles.move}>{change == null ? "—" : pct(change)}</span>
      <span className={styles.price}>{quote ? format(quote.price) : "Price unavailable"}</span>
      {(reason || note) && <span className={reason ? styles.why : styles.price}>{reason ?? note}</span>}
    </Link>;
  })}</div>;
}
