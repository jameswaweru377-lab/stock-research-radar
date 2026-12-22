import Link from "next/link";
import type { CSSProperties } from "react";
import { businessKinds, type BusinessKind } from "../lib/business-color";
import { treemap, type Box, type MarketMapData } from "../lib/market/market-map";
import { shortCompanyName } from "../lib/market/company-name";
import styles from "./market-map.module.css";
import { heatScale, heatTone } from "../lib/market/heat-tone";
import { mapLayout, sectorBody, sectorMove, type MapMove, type MapSize } from "../lib/market/market-map-reading";

const pct = (n: number | null) => n === null || !Number.isFinite(n) ? "—" : (Math.abs(n) < 0.05 ? "" : n > 0 ? "+" : "−") + Math.abs(n).toFixed(1) + "%";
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


/** Abbreviations of existing group labels only; never a new classification. */
const shortGroup: Record<BusinessKind, string> = {
  tech: "TECH", media: "MEDIA", shop: "SHOP", health: "HEALTH", money: "FIN", energy: "ENERGY", make: "IND", coin: "CRYPTO", rest: "OTHER",
};

/** Every company inside a labelled, separate business group. Neutral header strips carry group identity. */
export function CompanyMap({ data, moves, mode = "cap" }: { data: MarketMapData | null; moves?: Record<string, MapMove>; mode?: MapSize }) {
  if (!data) return <p className="d-block d-note">The market map is being prepared. The full list below still works.</p>;
  const observed = moves ?? Object.fromEntries(data.groups.flatMap(group => group.stocks.map(stock => [stock.symbol,
    { change: stock.change, asOf: data.session, source: "completed" as const }])));
  const groups = mapLayout(data, observed, mode);
  const weights = groups.map(group => group.weight), W = 1344, H = 580, w = 358, h = 1100;
  const wide = treemap(weights, { x: 0, y: 0, w: W, h: H }), tall = treemap(weights, { x: 0, y: 0, w, h });
  const scale = heatScale(Object.values(observed).map(move => move.change));
  const summaries = groups.map(group => sectorMove(group.stocks, observed));
  const summaryText = (i: number) => {
    const group = groups[i], s = summaries[i];
    return `${businessKinds[group.kind]} · ${pct(s.change)} market-cap weighted move of displayed stocks only · ${s.priced}/${s.total} prices · ${Math.round(100*s.capCoverage)}% of displayed market value covered`;
  };
  return <><div className={styles.map} role="group" aria-label={mode === "cap" ? "Largest US companies by market value and daily performance" : "Largest US companies by absolute daily move"}>{groups.map((group, g) => {
    const desktop = sectorBody(wide[g]), phone = sectorBody(tall[g]);
    const inner = treemap(group.weights, desktop), small = treemap(group.weights, phone);
    const summary = summaries[g];
    return <section key={group.kind} className={styles.sector} aria-label={summaryText(g)} data-sector={group.kind}
        style={place(wide[g], tall[g], W, H, w, h)}>
      <header className={styles.sectorHeader} title={summaryText(g)}>
        <span className={styles.sectorName}>{businessKinds[group.kind]}</span>
        <span aria-hidden="true" className={styles.sectorShort}>{shortGroup[group.kind]}</span>
        <span className={styles.sectorStat} data-dir={summary.change === null ? 0 : Math.sign(summary.change)}>{pct(summary.change)} <small>{summary.priced}/{summary.total}</small></span>
      </header>
      <div className={styles.sectorBody} role="list" aria-label={businessKinds[group.kind] + " companies"}>
        {group.stocks.map((stock, i) => {
          const move=observed[stock.symbol], change=move?.change ?? null, tone=heatTone(change,scale);
          const source=move?.source==="iex" ? "Alpaca IEX" : move?.source==="delayed_sip" ? "Alpaca SIP (15 min delayed)" : move?.source==="completed" ? "Completed session" : "Unavailable";
          const when=move?.asOf ? move.source==="completed" ? move.asOf : new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",dateStyle:"short",timeStyle:"short"}).format(new Date(move.asOf)) + " EAT" : "";
          const title=`${stock.symbol} ${shortCompanyName(stock.name)} · ${businessKinds[group.kind]} · ${change===null ? "Unavailable" : pct(change)} · ${source}${when ? " · "+when : ""}`;
          return <Link prefetch={false} role="listitem" key={stock.symbol} href={"/stocks/"+encodeURIComponent(stock.symbol)} title={title} aria-label={title}
            data-kind="move" data-sector={group.kind} data-size={size(inner[i])} data-phone={size(small[i])} className={styles.box}
            style={{...place(inner[i],small[i],desktop.w,desktop.h,phone.w,phone.h),"--k":tone.k,"--k-ink":tone.ink} as CSSProperties}>
            <span>{size(inner[i])==="l" ? shortCompanyName(stock.name) : stock.symbol}</span><b>{pct(change)}</b></Link>;
        })}
      </div>
    </section>;
  })}</div>
  <ul className={styles.sectors} aria-label="Business groups and displayed company coverage">{groups.map((group,g)=><li key={group.kind} title={summaryText(g)}>
    {businessKinds[group.kind]} <b data-dir={summaries[g].change===null ? 0 : Math.sign(summaries[g].change!)}>{pct(summaries[g].change)}</b> <small>{summaries[g].priced}/{summaries[g].total}</small>
  </li>)}</ul></>;
}
