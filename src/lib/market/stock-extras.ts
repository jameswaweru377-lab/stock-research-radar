type Bar = { high: number; low: number };
type Row = { date: string; revenue?: number; netIncome?: number };

/** Highest and lowest price in the last 252 daily bars, and where the price sits between them (0 to 100). */
export function yearRange(bars: Bar[], price: number | null) {
  const recent = bars.slice(-252);
  if (recent.length < 20 || price === null) return null;
  const high = Math.max(...recent.map(b => b.high)), low = Math.min(...recent.map(b => b.low));
  if (!(high > low)) return null;
  const at = Math.min(100, Math.max(0, (price - low) / (high - low) * 100));
  return { high, low, at, fromHigh: (price / high - 1) * 100, days: recent.length };
}

/** Sales growth against the period before, and profit as a share of sales, for the newest period that has them. */
export function marginsAndGrowth(rows: Row[]) {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted.at(-1), before = sorted.at(-2);
  if (!last) return null;
  const growth = last.revenue !== undefined && before?.revenue ? (last.revenue / before.revenue - 1) * 100 : null;
  const margin = last.revenue ? last.netIncome !== undefined ? last.netIncome / last.revenue * 100 : null : null;
  const profitGrowth = last.netIncome !== undefined && before?.netIncome && before.netIncome > 0 ? (last.netIncome / before.netIncome - 1) * 100 : null;
  return growth === null && margin === null && profitGrowth === null ? null : { date: last.date, growth, margin, profitGrowth };
}

/** Today's move against the middle move of similar companies, and how many of them moved less. */
export function againstPeers(own: number | null | undefined, peers: (number | null | undefined)[]) {
  const moves = peers.filter((v): v is number => typeof v === "number" && Number.isFinite(v)).sort((a, b) => a - b);
  if (own == null || moves.length < 3) return null;
  const mid = Math.floor(moves.length / 2), median = moves.length % 2 ? moves[mid] : (moves[mid - 1] + moves[mid]) / 2;
  return { median, ahead: moves.filter(v => v < own).length, of: moves.length, gap: own - median };
}
