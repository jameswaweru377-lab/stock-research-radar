import { readListingSymbols } from "@/lib/market/listing-snapshot.server";
import { IndexStrip, stripSymbols } from "./index-strip";
import { businessKinds } from "../lib/business-color";
import type { MapGroup, MarketMapData } from "../lib/market/market-map";
import { LiveMarketMap } from "./live-market-map";
import { MarketsReferenceHeading } from "./markets-reference-heading";


/** A headline made only from the figures on the map. */
export function marketHeadline(groups: readonly MapGroup[]): string {
  const known = groups.filter(group => group.change !== null && group.kind !== "rest").sort((a, b) => b.change! - a.change!), best = known[0], worst = known.at(-1);
  if (!best || !worst || best === worst) return "Markets";
  const name = (group: MapGroup) => businessKinds[group.kind], lower = (group: MapGroup) => name(group).toLowerCase();
  if (worst.change! >= 0) return `${name(best)} leads a rising market`;
  if (best.change! <= 0) return `${name(worst)} leads a falling market`;
  return `${name(best)} leads, ${lower(worst)} is falling`;
}

/** The top of the plain Markets page: the map, the kinds of business and the main US indexes. */
export async function MarketsTop({ map, initialTime }: { map: MarketMapData | null; initialTime: number }) {
  const strip = await readListingSymbols(stripSymbols.map(([symbol]) => symbol));
  return <><IndexStrip rows={strip?.rows ?? []}/>
  <div className="d-col" style={{ gap: 24 }}>
    <MarketsReferenceHeading initialTime={initialTime}/>
    <LiveMarketMap data={map} initialTime={initialTime}/>
  </div></>;
}
