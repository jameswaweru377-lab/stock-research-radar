import Link from "next/link";
import type { CSSProperties } from "react";
import { businessKinds } from "../lib/business-color";
import { treemap, type Box, type MarketMapData } from "../lib/market/market-map";
import { shortCompanyName } from "../lib/market/company-name";
import styles from "./market-map.module.css";

const pct = (n: number | null) => n === null || !Number.isFinite(n) ? "—" : (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(1) + "%";
/** One layout for computers and one for phones; CSS picks. */
export const place = (wide: Box, tall: Box, w: number, h: number, tw: number, th: number) => Object.fromEntries(
  (["x", "y", "w", "h"] as const).flatMap(key => [["--" + key, wide[key] / (key === "x" || key === "w" ? w : h) * 100 + "%"], ["--m" + key, tall[key] / (key === "x" || key === "w" ? tw : th) * 100 + "%"]])) as CSSProperties;
export const size = (box: Box) => box.w * box.h > 60_000 && box.w > 170 ? "l" : box.w > 92 && box.h > 74 ? "m" : "s";

/** Kinds of business only. */
export function BusinessMap({ data }: { data: MarketMapData | null }) {
  if (!data) return <p className="d-block d-note">The market map is being prepared.</p>;
  const caps = data.groups.map(group => group.cap), wide = treemap(caps, { x: 0, y: 0, w: 830, h: 340 }), tall = treemap(caps, { x: 0, y: 0, w: 358, h: 480 });
  return <div className={styles.map} data-size="small" role="list" aria-label="Biggest US companies by kind of business">{data.groups.map((group, i) =>
    <Link prefetch={false} href="/market-analysis" role="listitem" key={group.kind} data-kind={group.kind} data-size={size(wide[i])} data-phone={size(tall[i])} className={styles.box} style={place(wide[i], tall[i], 830, 340, 358, 480)}>
      <span>{businessKinds[group.kind]}</span><b>{pct(group.change)}</b></Link>)}</div>;
}

/** Every company, inside its kind of business. */
export function CompanyMap({ data }: { data: MarketMapData | null }) {
  if (!data) return <p className="d-block d-note">The market map is being prepared. The full list below still works.</p>;
  const caps = data.groups.map(group => group.cap), W = 1344, H = 580, w = 358, h = 1100;
  const wide = treemap(caps, { x: 0, y: 0, w: W, h: H }), tall = treemap(caps, { x: 0, y: 0, w, h });
  return <><div className={styles.map} role="list" aria-label="Biggest US companies: block size is company value">{data.groups.flatMap((group, g) => {
    const values = group.stocks.map(stock => stock.cap), inner = treemap(values, wide[g]), small = treemap(values, tall[g]);
    return group.stocks.map((stock, i) => <Link prefetch={false} role="listitem" key={stock.symbol} href={"/stocks/" + encodeURIComponent(stock.symbol)} title={`${shortCompanyName(stock.name)}, ${pct(stock.change)}`}
      data-kind={group.kind} data-size={size(inner[i])} data-phone={size(small[i])} className={styles.box} style={place(inner[i], small[i], W, H, w, h)}>
      <span>{size(inner[i]) === "l" ? shortCompanyName(stock.name) : stock.symbol}</span><b>{pct(stock.change)}</b></Link>);
  })}</div>
  <ul className="d-legend">{data.groups.map(group => <li key={group.kind}><i data-kind={group.kind}/>{businessKinds[group.kind]}</li>)}</ul></>;
}
