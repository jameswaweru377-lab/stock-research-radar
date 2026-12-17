import { readListingSymbols } from "@/lib/market/listing-snapshot.server";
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
  const known = groups.filter(group => group.change !== null && group.kind !== "rest").sort((a, b) => b.change! - a.change!), max = Math.max(.01, ...known.map(group => Math.abs(group.change!)));
  return <ul className={styles.kinds}>{known.map(group => <li key={group.kind}><span>{businessKinds[group.kind]}</span>
    <div className={styles.axis} data-kind={group.kind} data-down={group.change! < 0 || undefined}><i style={{ width: Math.abs(group.change!) / max * 50 + "%" }}/></div>
    <strong className={tone(group.change)}>{pct(group.change)}</strong></li>)}</ul>;
}

/** The top of the plain Markets page: the map, the kinds of business and the main US indexes. */
export async function MarketsTop({ map, initialTime }: { map: MarketMapData | null; initialTime: number }) {
  const data = await readListingSymbols(["SPY", "QQQ", "DIA", "IWM"]);
  return <><div className="d-col" style={{ gap: 24 }}>
    <MarketsReferenceHeading initialTime={initialTime} title={marketHeadline(map?.groups ?? [])}/>
    <CompanyMap data={map}/>
    {map && <p className="d-note">{map.groups.reduce((sum, group) => sum + group.stocks.length, 0)} of the biggest US companies at the close on {new Date(map.session + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}. Bigger blocks are worth more. Pick one to open its page.</p>}
  </div>
  <div className={styles.two}>
    {map && <section className="d-col"><h2 className="d-h2">Which kinds of business did best</h2><Kinds groups={map.groups}/></section>}
    <section className="d-col"><h2 className="d-h2">The main US indexes</h2><ul className={styles.three}>{([["SPY", "S&P 500"], ["QQQ", "Nasdaq 100"], ["DIA", "Dow Jones"], ["IWM", "Russell 2000"]] as const).map(([symbol, name]) => {
      const session = data?.rows.find(row => row.symbol === symbol)?.session;
      return <li key={symbol}><Link prefetch={false} href={"/stocks/" + symbol} title="A fund that follows this index, not the index level itself"><span><b>{name}</b><small>{session ? <>{symbol} fund, <CurrencyAmount value={session.close}/></> : "Price unavailable"}</small></span>
        <span className={tone(session?.change)}>{session?.sparkline && <AreaLine values={session.sparkline} height={40} fill={false} width={2.5} label={symbol + " last five sessions"}/>}</span><strong className={tone(session?.change)}>{pct(session?.change)}</strong></Link></li>;
    })}</ul>
    <p className="d-note">Prices are for the funds that follow each index, not the index level itself. The day&apos;s change tracks the index closely.</p>
    <Link className={"d-block " + styles.crypto} data-kind="coin" href="/crypto-markets"><b>Bitcoin never closes</b><span>See crypto prices</span></Link></section>
  </div></>;
}
