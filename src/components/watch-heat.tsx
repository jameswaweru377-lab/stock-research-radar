"use client";
import Link from "next/link";
import { businessKind } from "../lib/business-color";
import { shortCompanyName } from "../lib/market/company-name";
import { treemap } from "../lib/market/market-map";
import type { SessionQuote } from "../lib/market/session-quote";
import { AreaLine } from "./area-line";
import { place, size } from "./market-map";
import map from "./market-map.module.css";
import styles from "./watch-heat.module.css";

const pct = (n: number | null | undefined) => n == null || !Number.isFinite(n) ? "—" : (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";
export type HeatStock = { symbol: string; name?: string; group?: string; quote?: SessionQuote; closes?: number[]; reason: string | null; note?: string | null };
/** Saved stocks as the Markets-page map: blocks in their business colour, with each stock's price line. Stocks that need a look get double the area. */
export function WatchHeat({ stocks, height = 460, phoneHeight = 760, width = 1344 }: { stocks: HeatStock[]; height?: number; phoneHeight?: number; width?: number }) {
  // shortcut: no market values for saved stocks, so area is 2 for stocks needing a look and 1 for the rest; use real company value if it is ever saved.
  const sorted = [...stocks].sort((a, b) => Number(!!b.reason) - Number(!!a.reason));
  const weights = sorted.map(stock => stock.reason ? 2 : 1), W = width, H = height, w = 358, h = phoneHeight;
  const wide = treemap(weights, { x: 0, y: 0, w: W, h: H }), tall = treemap(weights, { x: 0, y: 0, w, h });
  return <div className={`${map.map} ${styles.wrap}`} style={{ "--wh": height + "px", "--wph": phoneHeight + "px" } as React.CSSProperties} role="list" aria-label="Your saved stocks">{sorted.map((stock, i) => {
    const { symbol, name, quote, closes, reason, note } = stock, big = size(wide[i]) !== "s";
    return <Link key={symbol} role="listitem" prefetch={false} href={"/stocks/" + encodeURIComponent(symbol)} title={`${name ? shortCompanyName(name) : symbol}, ${pct(quote?.changePercent)}`}
      data-kind={businessKind(symbol, stock.group)} data-size={size(wide[i])} data-phone={size(tall[i])} className={map.box} style={place(wide[i], tall[i], W, H, w, h)}>
      <span>{big && name ? shortCompanyName(name) : symbol}</span><b>{pct(quote?.changePercent)}</b>
      {big && (reason || note) && <span className={styles.reason}>{reason ?? note}</span>}
      {closes && closes.length > 1 && <span className={styles.line}><AreaLine values={closes} height={64} label={`${symbol} closing prices`}/></span>}
    </Link>;
  })}</div>;
}
