"use client";
import Link from "next/link";
import { useState } from "react";
import { shortCompanyName } from "../lib/market/company-name";
import { treemap, type Box } from "../lib/market/market-map";
import { AreaLine } from "./area-line";
import { place, size } from "./market-map";
import map from "./market-map.module.css";
import styles from "./watch-heat.module.css";

/** The biggest move on screen, at least 3%, so a quiet day stays pale. Every map on one page should share it. */
export const heatScale = (changes: readonly (number | null | undefined)[]) => Math.max(3, ...changes.map(c => c != null && Number.isFinite(c) ? Math.abs(c) : 0));
const mix = (a: readonly number[], b: readonly number[], t: number) => "#" + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join("");
const green = { pale: [143, 211, 165], deep: [10, 74, 32] }, red = { pale: [240, 163, 160], deep: [122, 18, 14] };
/** Block colour from the day's move: smooth green for a rise, smooth red for a fall, grey for no move.
 * The biggest move on screen (or 3%, whichever is bigger) gets the deepest shade. The square root keeps a 10% move
 * visible beside a 90% one (about a third of full colour, not a ninth). */
export function heatTone(change: number | null | undefined, scale = 3) {
  if (change == null || !Number.isFinite(change) || Math.abs(change) < 0.05) return { k: "#5b6770", ink: "#fff", sub: "#e3e8ec", t: 0 };
  const t = Math.min(1, Math.sqrt(Math.abs(change) / Math.max(3, scale))), side = change > 0 ? green : red, dark = t >= 0.45;
  return { k: mix(side.pale, side.deep, t), ink: dark ? "#fff" : "#13202b", sub: dark ? "#eef3f0" : "#2a3640", t };
}
const pct = (n: number | null | undefined) => n == null || !Number.isFinite(n) ? "—" : (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";
export type HeatStock = { symbol: string; name?: string; group?: string; quote?: { changePercent: number | null; feed?: string | null; status?: string; session?: string }; closes?: number[]; reason: string | null; label?: string | null; news?: { headline: string; at: string | null } };
/** Stretch a line of length total so the part [a, b] grows by k and the rest shrinks to fit; boundaries between blocks stay in order. */
const stretch = (v: number, a: number, b: number, total: number, k: number) => { const grow = Math.max(1, Math.min(k, 0.85 * total / (b - a || 1))), o = total - (b - a) < 1 ? 1 : (total - grow * (b - a)) / (total - (b - a)); return v <= a ? v * o : v <= b ? a * o + (v - a) * grow : a * o + (b - a) * grow + (v - b) * o; };
export const warp = (box: Box, hot: Box, W: number, H: number, kx: number, ky: number): Box => { const x = stretch(box.x, hot.x, hot.x + hot.w, W, kx), y = stretch(box.y, hot.y, hot.y + hot.h, H, ky); return { x, y, w: stretch(box.x + box.w, hot.x, hot.x + hot.w, W, kx) - x, h: stretch(box.y + box.h, hot.y, hot.y + hot.h, H, ky) - y }; };
const ago = (at: string | null, now: number) => { const m = at ? Math.round((now - Date.parse(at)) / 60_000) : NaN; return !Number.isFinite(m) || m < 0 ? "" : m < 60 ? Math.max(m, 1) + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; };
/** Saved stocks as a heat map: block colour shows the day's move, with each stock's price line. Stocks that need a look get double the area. */
export function WatchHeat({ stocks, height = 460, phoneHeight = 760, width = 1344, bySize = false, share, ariaLabel = "Your saved stocks", scale }: { stocks: HeatStock[]; height?: number; phoneHeight?: number; width?: number; bySize?: boolean; share?: number; ariaLabel?: string; scale?: number }) {
  const shade = scale ?? heatScale(stocks.map(stock => stock.quote?.changePercent));
  // shortcut: no market values for saved stocks, so area is 2 for stocks needing a look and 1 for the rest; use real company value if it is ever saved.
  // bySize: area follows the size of the day's move (floor 0.8 so a tiny move stays readable); otherwise 2 for stocks needing a look, 1 for the rest.
  const weight = (stock: HeatStock) => bySize ? Math.max(0.8, Math.abs(stock.quote?.changePercent ?? 0)) : stock.reason ? 2 : 1;
  // A block with news stretches in place on hover or focus: the grid is stretched around it (more sideways than up and down), so every block keeps its place and order and the others are squeezed.
  const [hot, setHot] = useState<string | null>(null), [now] = useState(() => Date.now());
  const sorted = [...stocks].sort((a, b) => weight(b) - weight(a)), weights = sorted.map(weight), W = width, H = height, w = 358, h = phoneHeight;
  const wide = treemap(weights, { x: 0, y: 0, w: W, h: H }), tall = treemap(weights, { x: 0, y: 0, w, h });
  const at = sorted.findIndex(stock => stock.symbol === hot);
  const wideNow = at < 0 ? wide : wide.map(box => warp(box, wide[at], W, H, 1.7, 1.3)), tallNow = at < 0 ? tall : tall.map(box => warp(box, tall[at], w, h, 1.7, 1.3));
  return <div className={`${map.map} ${styles.wrap}`} style={(share === undefined ? { "--wh": height + "px", "--wph": phoneHeight + "px" } : { "--wh": `calc(max(520px, 75svh) * ${share})`, "--wph": `calc(max(560px, 75svh) * ${share})` }) as React.CSSProperties} role="list" aria-label={ariaLabel} onMouseLeave={() => setHot(null)}>{sorted.map((stock, i) => {
    const { symbol, name, quote, closes, news } = stock, delayed = quote?.feed === "delayed_sip" && quote.status === "current" && quote.session === "regular";
    const label = stock.label ?? (delayed ? "15 min delayed" : null), big = size(wideNow[i]) !== "s", tone = heatTone(quote?.changePercent, shade);
    return <Link key={symbol} role="listitem" prefetch={false} href={"/stocks/" + encodeURIComponent(symbol)} title={`${name ? shortCompanyName(name) : symbol}, ${pct(quote?.changePercent)}${delayed ? ", price delayed about 15 minutes" : ""}`}
      data-kind="move" data-size={size(wideNow[i])} data-phone={size(tallNow[i])} className={`${map.box} ${styles.slide} ${symbol === hot ? styles.on : ""}`} onMouseEnter={news ? () => setHot(symbol) : undefined} onFocus={news ? () => setHot(symbol) : undefined} onBlur={news ? () => setHot(null) : undefined} style={{ ...place(wideNow[i], tallNow[i], W, H, w, h), "--k": tone.k, "--k-ink": tone.ink, "--k-sub": tone.sub } as React.CSSProperties}>
      <span>{big && name ? shortCompanyName(name) : symbol}</span><span className={styles.mid}><b className={styles.move} data-dir={Math.sign(quote?.changePercent ?? 0)}>{pct(quote?.changePercent)}</b>{label && <span className={styles.label}>{label}</span>}</span>
      {news && <div className={styles.news}><span className={styles.top}><i/>Latest news</span><p>{news.headline}</p><span className={styles.foot}><span>{ago(news.at, now)}</span><span>Open stock ↗</span></span></div>}
      {closes && closes.length > 1 && <span className={styles.line}><AreaLine values={closes} height={64} label={`${symbol} closing prices`}/></span>}
    </Link>;
  })}</div>;
}
