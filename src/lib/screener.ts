import type { StockSummary } from "./data/types";

export const sortKeys = ["symbol", "name", "sector", "price", "return1y"] as const;
export type ScreenFilters = { query?: string; sector?: string; sortKey?: typeof sortKeys[number]; direction?: "asc" | "desc" };

export function screenStocks(items: StockSummary[], filters: ScreenFilters): StockSummary[] {
  const query = filters.query?.trim().toLowerCase() ?? "";
  const key = filters.sortKey ?? "symbol";
  const multiplier = filters.direction === "desc" ? -1 : 1;
  return items.filter(item => (!filters.sector || item.sector === filters.sector) &&
    [item.symbol, item.name].some(value => value.toLowerCase().includes(query))).sort((a, b) => {
    if (key === "price" || key === "return1y") {
      const first = a[key].data;
      const second = b[key].data;
      const firstKnown = first !== null && Number.isFinite(first);
      const secondKnown = second !== null && Number.isFinite(second);
      if (firstKnown && secondKnown) return (first - second) * multiplier || a.symbol.localeCompare(b.symbol);
      return Number(secondKnown) - Number(firstKnown) || a.symbol.localeCompare(b.symbol);
    }
    return a[key].localeCompare(b[key]) * multiplier || a.symbol.localeCompare(b.symbol);
  });
}
