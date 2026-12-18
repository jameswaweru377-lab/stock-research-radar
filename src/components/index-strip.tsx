import Link from "next/link";
import type { MarketListing } from "../lib/market/listing-browser";
import styles from "./markets-top.module.css";

/** Index funds and sector funds shown in the moving strip. A fund that follows an index, not the index level itself. */
export const stripSymbols = [["SPY", "S&P 500"], ["QQQ", "Nasdaq 100"], ["DIA", "Dow"], ["IWM", "Russell 2000"], ["XLK", "Technology"], ["XLF", "Financials"], ["XLE", "Energy"], ["XLV", "Health care"]] as const;
const pct = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";

/** Last-close moves of the main index funds, sliding past. Pauses on touch; still when the device asks for less motion. A fund with no saved price is left out. */
export function IndexStrip({ rows }: { rows: MarketListing[] }) {
  const items = stripSymbols.flatMap(([symbol, name]) => {
    const change = rows.find(row => row.symbol === symbol)?.session?.change;
    return typeof change === "number" && Number.isFinite(change) ? [{ symbol, name, change }] : [];
  });
  if (!items.length) return null;
  const list = (hidden: boolean) => <ul className={styles.stripList} aria-hidden={hidden || undefined}>{items.map(item => <li key={item.symbol}><Link prefetch={false} tabIndex={hidden ? -1 : undefined} href={"/stocks/" + item.symbol} title={item.symbol + " fund, last close"}><b>{item.name}</b><span className={item.change > 0 ? "d-up" : item.change < 0 ? "d-down" : undefined}>{pct(item.change)}</span></Link></li>)}</ul>;
  return <section className={styles.strip} aria-label="Index funds at the last close"><div className={styles.stripTrack}>{list(false)}{list(true)}</div><small className={styles.stripNote}>Last close</small></section>;
}
