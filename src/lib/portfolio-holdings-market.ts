import { exactHoldingTicker, isCurrentPortfolioMark, type DelayedPortfolioMark } from "./portfolio-delayed";
import { estimateStartingCents, type Holding } from "./personal-holdings";

type Marks = Readonly<Record<string, DelayedPortfolioMark>>;

export function holdingMarketQuote(row: Holding, marks: Marks, now: number) {
  const symbol = exactHoldingTicker(row.label);
  const mark = symbol && Object.hasOwn(marks, symbol) ? marks[symbol] : undefined;
  const shares = Number(row.shares);
  if (!mark || !Number.isFinite(shares) || shares <= 0 || !isCurrentPortfolioMark(mark, now)) return null;
  const valueCents = shares * mark.price * 100;
  return Number.isSafeInteger(Math.round(valueCents)) ? {mark, shares, valueCents} : null;
}

export function estimateMarketGain(
  rows: readonly Holding[], marks: Marks, now: number,
) {
  let bought = 0, current = 0, compared = 0;
  for (const row of rows) {
    const quote = holdingMarketQuote(row, marks, now);
    const basis = estimateStartingCents(row);
    if (!quote || basis === null || basis <= 0) continue;
    bought += basis;
    current += quote.valueCents;
    compared++;
  }
  const cents = current - bought;
  return compared && Number.isSafeInteger(Math.round(bought)) && Number.isSafeInteger(Math.round(current))
    ? {cents, rate:cents / bought, compared} : null;
}

export function summarizeHoldingMarket(
  rows: readonly Holding[], marks: Readonly<Record<string, DelayedPortfolioMark>>, now: number,
) {
  let market = 0, prior = 0, change = 0, priced = 0, compared = 0;
  let oldest = Infinity, asOf: string | null = null;
  for (const row of rows) {
    const quote = holdingMarketQuote(row, marks, now);
    if (!quote) continue;
    const {mark, shares, valueCents} = quote;
    const current = valueCents / 100;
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
