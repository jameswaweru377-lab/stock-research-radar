import { readListingMovers, readListingSymbols } from "@/lib/market/listing-snapshot.server";
import { topMoves } from "../lib/market/today-movers";
import { MoverBars } from "./mover-bars";
import { IndexStrip, stripSymbols } from "./index-strip";
import { businessKinds } from "../lib/business-color";
import type { MapGroup, MarketMapData } from "../lib/market/market-map";
import { AreaLine } from "./area-line";
import { CompanyMap } from "./market-map";
import { CurrencyAmount } from "./currency";
import { MarketsReferenceHeading } from "./markets-reference-heading";
import Link from "next/link";
import styles from "./markets-top.module.css";

const pct = (n: number | null | undefined) => n == null || !Number.isFinite(n) ? "—" : (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";
const tone = (n: number | null | undefined) => n == null || n === 0 ? "" : n > 0 ? "d-up" : "d-down";

/** A headline made only from the figures on the map. */
export function marketHeadline(groups: readonly MapGroup[]): string {
  const known = groups.filter(group => group.change !== null && group.kind !== "rest").sort((a, b) => b.change! - a.change!), best = known[0], worst = known.at(-1);
  if (!best || !worst || best === worst) return "Markets";
  const name = (group: MapGroup) => businessKinds[group.kind], lower = (group: MapGroup) => name(group).toLowerCase();
  if (worst.change! >= 0) return `${name(best)} leads a rising market`;
  if (best.change! <= 0) return `${name(worst)} leads a falling market`;
  return `${name(best)} leads, ${lower(worst)} is falling`;
}

function Kinds({ groups }: { groups: readonly MapGroup[] }) {
  const known = groups.filter(group => group.change !== null && group.kind !== "rest").sort((a, b) => b.change! - a.change!);
  const down = Math.max(0, ...known.map(group => -group.change!)), up = Math.max(0, ...known.map(group => group.change!)), span = Math.max(.01, down + up);
  // The zero line sits where the longest fall ends, so a day with no falls does not leave a wide empty gap after each name.
  const zero = Math.max(down / span * 100, 3);
  return <ul className={styles.kinds} style={{ "--zero": zero + "%" } as React.CSSProperties}>{known.map(group => <li key={group.kind}><span>{businessKinds[group.kind]}</span>
    <div className={styles.axis} data-kind={group.kind} data-down={group.change! < 0 || undefined}><i style={{ width: (group.change! > 0 ? group.change! / Math.max(up, .01) * (100 - zero) : -group.change! / Math.max(down, .01) * zero) + "%" }}/></div>
    <strong className={tone(group.change)}>{pct(group.change)}</strong></li>)}</ul>;
}

/** The top of the plain Markets page: the map, the kinds of business and the main US indexes. */
export async function MarketsTop({ map, initialTime }: { map: MarketMapData | null; initialTime: number }) {
  const [strip, gainers, losers] = await Promise.all([readListingSymbols(stripSymbols.map(([symbol]) => symbol)), readListingMovers("gainers"), readListingMovers("losers")]);
  const up = topMoves(gainers, true), down = topMoves(losers, false);
  return <><IndexStrip rows={strip?.rows ?? []}/>
  <div className="d-col" style={{ gap: 24 }}>
    <MarketsReferenceHeading initialTime={initialTime} title={marketHeadline(map?.groups ?? [])}/>
    <CompanyMap data={map}/>
    {map && <p className="d-note">{map.groups.reduce((sum, group) => sum + group.stocks.length, 0)} of the biggest US companies at the close on {new Date(map.session + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}. Bigger blocks are worth more. Pick one to open its page.</p>}
  </div>
  <div className={styles.two}>
    {map && <section className="d-col"><h2 className="d-h2">Which kinds of business did best</h2><Kinds groups={map.groups}/></section>}
    {(up.length > 0 || down.length > 0) && <section className="d-col"><div className="d-between"><h2 className="d-h2">Biggest moves</h2><Link className="d-link" href="/market-movers">Full list</Link></div><MoverBars up={up} down={down}/></section>}
  </div></>;
}
