import { shareScale, type Portfolio } from "./paper-portfolio";

export type PaperSale = { symbol: string; quantity: number; priceCents: number; at: string; gainCents: number };
/** Average price paid per share (fees included) for open holdings, and the result of every practice sale. */
export function paperCosts(events: Portfolio["events"]) {
  const open = new Map<string, { units: number; cents: number }>(), sales: PaperSale[] = [];
  for (const event of events) {
    if (event.kind !== "fill") continue;
    const { symbol, side, quantity, priceCents, feeCents } = event.order, units = Math.round(quantity * shareScale);
    const held = open.get(symbol) ?? { units: 0, cents: 0 };
    if (side === "buy") open.set(symbol, { units: held.units + units, cents: held.cents + quantity * priceCents + feeCents });
    else {
      const cost = held.units ? held.cents * units / held.units : 0, left = held.units - units;
      sales.push({ symbol, quantity, priceCents, at: event.at, gainCents: Math.round(quantity * priceCents - feeCents - cost) });
      if (left > 0) open.set(symbol, { units: left, cents: held.cents - cost }); else open.delete(symbol);
    }
  }
  return { sales, averageCents: Object.fromEntries([...open].map(([symbol, held]) => [symbol, held.cents / (held.units / shareScale)])) as Record<string, number> };
}
