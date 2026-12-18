"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { shortCompanyName } from "../lib/market/company-name";
import { treemap } from "../lib/market/market-map";
import type { SessionQuote } from "../lib/market/session-quote";
import { AreaLine } from "./area-line";
import { place, size } from "./market-map";
import map from "./market-map.module.css";
import styles from "./watch-heat.module.css";

// shortcut: colours cycle by position so a mostly-tech list is not all blue; they no longer show the kind of business.
const palette = ["tech", "shop", "health", "money", "media", "make"];
const pct = (n: number | null | undefined) => n == null || !Number.isFinite(n) ? "—" : (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";
export type HeatStock = { symbol: string; name?: string; group?: string; quote?: SessionQuote; closes?: number[]; reason: string | null; label?: string | null; news?: { headline: string; at: string | null } };
const ago = (at: string | null, now: number) => { const m = at ? Math.round((now - Date.parse(at)) / 60_000) : NaN; return !Number.isFinite(m) || m < 0 ? "" : m < 60 ? Math.max(m, 1) + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; };
/** Saved stocks as the Markets-page map: blocks in their business colour, with each stock's price line. Stocks that need a look get double the area. */
export function WatchHeat({ stocks, height = 460, phoneHeight = 760, width = 1344, bySize = false, share, ariaLabel = "Your saved stocks" }: { stocks: HeatStock[]; height?: number; phoneHeight?: number; width?: number; bySize?: boolean; share?: number; ariaLabel?: string }) {
  // shortcut: no market values for saved stocks, so area is 2 for stocks needing a look and 1 for the rest; use real company value if it is ever saved.
  // bySize: area follows the size of the day's move (floor 0.8 so a tiny move stays readable); otherwise 2 for stocks needing a look, 1 for the rest.
  const weight = (stock: HeatStock) => bySize ? Math.max(0.8, Math.abs(stock.quote?.changePercent ?? 0)) : stock.reason ? 2 : 1;
  // A block with news stretches in place on hover or focus: it gets more weight, so its neighbours are squeezed smaller. The pause stops blocks twitching while the layout moves under the pointer.
  const [hot, setHot] = useState<string | null>(null), pause = useRef(0), [now] = useState(() => Date.now());
  const choose = (symbol: string | null, at: number) => { if (symbol === hot || (symbol && at < pause.current)) return; pause.current = at + 320; setHot(symbol); };
  const sorted = [...stocks].sort((a, b) => weight(b) - weight(a)), weights = sorted.map(stock => weight(stock) * (stock.symbol === hot ? 2.4 : 1)), W = width, H = height, w = 358, h = phoneHeight;
  const wide = treemap(weights, { x: 0, y: 0, w: W, h: H }), tall = treemap(weights, { x: 0, y: 0, w, h });
  return <div className={`${map.map} ${styles.wrap}`} style={(share === undefined ? { "--wh": height + "px", "--wph": phoneHeight + "px" } : { "--wh": `calc(max(520px, 75svh) * ${share})`, "--wph": `calc(max(560px, 75svh) * ${share})` }) as React.CSSProperties} role="list" aria-label={ariaLabel} onMouseLeave={e => choose(null, e.timeStamp)}>{sorted.map((stock, i) => {
    const { symbol, name, quote, closes, label, news } = stock, big = size(wide[i]) !== "s";
    return <Link key={symbol} role="listitem" prefetch={false} href={"/stocks/" + encodeURIComponent(symbol)} title={`${name ? shortCompanyName(name) : symbol}, ${pct(quote?.changePercent)}`}
      data-kind={palette[i % palette.length]} data-size={size(wide[i])} data-phone={size(tall[i])} className={`${map.box} ${styles.slide} ${symbol === hot ? styles.on : ""}`} onMouseEnter={news ? e => choose(symbol, e.timeStamp) : undefined} onFocus={news ? e => choose(symbol, e.timeStamp) : undefined} onBlur={news ? e => choose(null, e.timeStamp) : undefined} style={place(wide[i], tall[i], W, H, w, h)}>
      <span>{big && name ? shortCompanyName(name) : symbol}</span><span className={styles.mid}><b className={styles.move} data-dir={Math.sign(quote?.changePercent ?? 0)}>{pct(quote?.changePercent)}</b>{label && <span className={styles.label}>{label}</span>}</span>
      {news && <div className={styles.news}><p>{news.headline}</p>{ago(news.at, now) && <small>{ago(news.at, now)}</small>}</div>}
      {closes && closes.length > 1 && <span className={styles.line}><AreaLine values={closes} height={64} label={`${symbol} closing prices`}/></span>}
    </Link>;
  })}</div>;
}
