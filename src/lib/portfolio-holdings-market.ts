import { exactHoldingTicker, isCurrentPortfolioMark, type DelayedPortfolioMark } from "./portfolio-delayed";
import type { Holding } from "./personal-holdings";

export function summarizeHoldingMarket(
  rows: readonly Holding[], marks: Readonly<Record<string, DelayedPortfolioMark>>, now: number,
) {
  let market = 0, prior = 0, change = 0, priced = 0, compared = 0;
  let oldest = Infinity, asOf: string | null = null;
  for (const row of rows) {
    const symbol = exactHoldingTicker(row.label);
    const mark = symbol && Object.hasOwn(marks, symbol) ? marks[symbol] : undefined;
    const shares = Number(row.shares);
    if (!mark || !Number.isFinite(shares) || shares <= 0 || !isCurrentPortfolioMark(mark, now)) continue;
    const current = shares * mark.price;
    if (!Number.isSafeInteger(Math.round(current * 100))) continue;
    market += current;
    priced++;
    const timestamp = Date.parse(mark.asOf);
    if (timestamp < oldest) { oldest = timestamp; asOf = mark.asOf; }
    const reference = mark.previousClose;
    if (reference === undefined || !Number.isFinite(reference) || reference <= 0) continue;
    const comparison = shares * reference;
    if (!Number.isSafeInteger(Math.round(comparison * 100)) || comparison <= 0) continue;
    prior += comparison;
    change += current - comparison;
    compared++;
  }
  const cents = (usd: number) => {
    const rounded = Math.round(Math.abs(usd) * 100) * Math.sign(usd);
    return Number.isSafeInteger(rounded) ? (rounded || 0) : null;
  };
  const rate = change / prior;
  return {
    positions: rows.length, priced, compared, asOf,
    marketCents: priced ? cents(market) : null,
    dailyCents: compared ? cents(change) : null,
    dailyRate: Number.isFinite(rate) ? rate : null,
  };
}
