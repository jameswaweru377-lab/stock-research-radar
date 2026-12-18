"use client";
import Link from "next/link";
import { businessKind } from "../lib/business-color";
import { shortCompanyName } from "../lib/market/company-name";
import type { SessionQuote } from "../lib/market/session-quote";
import { AreaLine } from "./area-line";
import { useCurrency } from "./currency";
import { heatShare } from "../lib/market/heat";
import styles from "./stock-tile.module.css";

const pct = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";
/** One stock as a block in its business color, with about three months of closes. */
export function StockTile({ symbol, name, group, quote, closes, note, big = false, heat = false }: { symbol: string; name?: string; group?: string; quote?: SessionQuote; closes?: number[]; note?: string; big?: boolean; heat?: boolean }) {
  const { format } = useCurrency();
  const change = quote?.changePercent;
  return <Link href={"/stocks/" + encodeURIComponent(symbol)} prefetch={false} className={styles.tile} data-kind={businessKind(symbol, group)} data-big={big || undefined} data-heat={heat ? (change == null || change === 0 ? "flat" : change > 0 ? "up" : "down") : undefined} style={heat ? { "--share": heatShare(change) } as React.CSSProperties : undefined}>
    <span className={styles.text}>
      <span className={styles.head}><b>{name ? shortCompanyName(name) : symbol}</b>{name && <small>{symbol}</small>}</span>
      <span className={styles.price}><strong>{quote ? format(quote.price) : "Price unavailable"}</strong>{change != null && <em>{pct(change)}{!big && !note && (quote?.status === "current" ? " today" : " last session")}</em>}</span>
      {note && <small>{note}</small>}
    </span>
    {closes ? <AreaLine values={closes} height={big ? 170 : 96} label={`${symbol} closing prices over the last ${closes.length} trading days`}/> : <span className={styles.quiet} aria-hidden="true"/>}
  </Link>;
}
