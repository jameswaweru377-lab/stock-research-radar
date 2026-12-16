import { businessKind, type BusinessKind } from "../business-color";

export type MapStock = { symbol: string; name: string; cap: number; change: number | null; kind: BusinessKind };
export type MapGroup = { kind: BusinessKind; cap: number; change: number | null; stocks: MapStock[] };
export type MarketMapData = { session: string; groups: MapGroup[] };
export type Box = { x: number; y: number; w: number; h: number };

type Row = { symbol: string; name: string; etf?: boolean; sector?: string; marketCap?: number; session?: { change: number | null } };
/** The biggest companies grouped by kind of business. A group's move is weighted by company value. */
export function marketMapGroups(rows: readonly Row[]): MapGroup[] {
  const groups = new Map<BusinessKind, MapStock[]>();
  for (const row of rows) {
    if (row.etf || !row.marketCap || !(row.marketCap > 0)) continue;
    const kind = businessKind(row.symbol, row.sector);
    const stock = { symbol: row.symbol, name: row.name, cap: row.marketCap, change: row.session?.change ?? null, kind };
    groups.set(kind, [...groups.get(kind) ?? [], stock]);
  }
  return [...groups].map(([kind, stocks]) => {
    const priced = stocks.filter(stock => stock.change !== null && Number.isFinite(stock.change));
    const weight = priced.reduce((sum, stock) => sum + stock.cap, 0);
    return { kind, cap: stocks.reduce((sum, stock) => sum + stock.cap, 0), stocks: stocks.sort((a, b) => b.cap - a.cap),
      change: weight ? priced.reduce((sum, stock) => sum + stock.change! * stock.cap, 0) / weight : null };
  }).sort((a, b) => b.cap - a.cap);
}

/** Squarified treemap. Sizes must be positive and sorted largest first; boxes come back in the same order. */
export function treemap(sizes: readonly number[], box: Box): Box[] {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  if (!(total > 0)) return [];
  const areas = sizes.map(size => size / total * box.w * box.h), out: Box[] = [];
  let { x, y, w, h } = box, start = 0;
  const worst = (from: number, to: number, side: number) => {
    const row = areas.slice(from, to), sum = row.reduce((a, b) => a + b, 0);
    return Math.max(side * side * row[0] / (sum * sum), sum * sum / (side * side * row.at(-1)!));
  };
  while (start < areas.length) {
    const side = Math.min(w, h);
    let end = start + 1;
    while (end < areas.length && worst(start, end + 1, side) <= worst(start, end, side)) end++;
    const sum = areas.slice(start, end).reduce((a, b) => a + b, 0), depth = sum / side;
    let offset = 0;
    for (let i = start; i < end; i++) {
      const length = areas[i] / depth;
      out.push(w >= h ? { x, y: y + offset, w: depth, h: length } : { x: x + offset, y, w: length, h: depth });
      offset += length;
    }
    if (w >= h) { x += depth; w -= depth; } else { y += depth; h -= depth; }
    start = end;
  }
  return out;
}
