import { canRefreshPortfolioQuotes, exactHoldingTicker, isCurrentPortfolioMark, type DelayedPortfolioMark, type PortfolioCompletedChange } from "./portfolio-delayed";
import { estimateStartingCents, type Holding } from "./personal-holdings";

type Marks = Readonly<Record<string, DelayedPortfolioMark>>;

/** A current delayed quote, or while no delayed session runs, the last completed session's close. */
export function holdingMarketQuote(row: Holding, marks: Marks, now: number, completed?: PortfolioCompletedChange) {
  const symbol = exactHoldingTicker(row.label);
  const shares = Number(row.shares);
  if (!symbol || !Number.isFinite(shares) || shares <= 0) return null;
  const mark = Object.hasOwn(marks, symbol) ? marks[symbol] : undefined;
  if (mark && isCurrentPortfolioMark(mark, now)) {
    const valueCents = shares * mark.price * 100;
    return Number.isSafeInteger(Math.round(valueCents)) ? {mark, shares, valueCents} : null;
  }
  const closed = !canRefreshPortfolioQuotes(now) && completed?.closes && Object.hasOwn(completed.closes, symbol) ? completed.closes[symbol] : undefined;
  if (!closed || !Number.isFinite(closed.close) || closed.close <= 0) return null;
  const valueCents = shares * closed.close * 100;
  return Number.isSafeInteger(Math.round(valueCents))
    ? {mark: {price: closed.close, asOf: completed!.session, ...(closed.previousClose ? {previousClose: closed.previousClose} : {})} as DelayedPortfolioMark, shares, valueCents, closeSession: completed!.session}
    : null;
}

type HoldingQuote = NonNullable<ReturnType<typeof holdingMarketQuote>> & {heldClose?: string};
/** Pass `quote` to value each row the way its table row is valued (for example with retained prices). */
type QuoteFor = (row: Holding) => HoldingQuote | null;

export function estimateMarketGain(
  rows: readonly Holding[], marks: Marks, now: number, completed?: PortfolioCompletedChange,
  quote: QuoteFor = row => holdingMarketQuote(row, marks, now, completed),
) {
  let bought = 0, current = 0, compared = 0;
  for (const row of rows) {
    const quoted = quote(row);
    const basis = estimateStartingCents(row);
    if (!quoted || basis === null || basis <= 0) continue;
    bought += basis;
    current += quoted.valueCents;
    compared++;
  }
  const cents = current - bought;
  return compared && Number.isSafeInteger(Math.round(bought)) && Number.isSafeInteger(Math.round(current))
    ? {cents, rate:cents / bought, compared} : null;
}

export function summarizeHoldingMarket(
  rows: readonly Holding[], marks: Readonly<Record<string, DelayedPortfolioMark>>, now: number, completed?: PortfolioCompletedChange,
  quoteFor: QuoteFor = row => holdingMarketQuote(row, marks, now, completed),
) {
  let market = 0, prior = 0, change = 0, priced = 0, compared = 0;
  let oldest = Infinity, asOf: string | null = null, closeSession: string | null = null;
  for (const row of rows) {
    const quote = quoteFor(row);
    if (!quote) continue;
    const {mark, shares, valueCents} = quote;
    const current = valueCents / 100;
    market += current;
    priced++;
    if ("closeSession" in quote && quote.closeSession) closeSession = quote.closeSession;
    else if (!quote.heldClose) {
      const timestamp = Date.parse(mark.asOf);
      if (timestamp < oldest) { oldest = timestamp; asOf = mark.asOf; }
    }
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
    positions: rows.length, priced, compared, asOf, closeSession,
    marketCents: priced ? cents(market) : null,
    dailyCents: compared ? cents(change) : null,
    dailyRate: Number.isFinite(rate) ? rate : null,
  };
}

/** Broker apps show tiny fractional holdings rounded (0.0063 shares as "0.01"), and shares × price then overstates the
 * holding. When the entered count, at its own precision, agrees with value ÷ price, use the worked-out count instead.
 * Returns null to keep the entered count (no value, no price, a whole-number match already exact, or a disagreement). */
export function sharesFromValue(row: Holding, price: number | null | undefined): string | null {
  if (row.shares === null || row.valueCents === null || row.valueCents <= 0 || !price || !Number.isFinite(price) || price <= 0) return null;
  const entered = Number(row.shares), decimals = (row.shares.split(".")[1] ?? "").length;
  const derived = row.valueCents / 100 / price;
  if (!(entered > 0) || !Number.isFinite(derived) || Math.abs(derived - entered) > 0.5 * 10 ** -decimals * (1 + 1e-9)) return null;
  const text = derived.toFixed(8).replace(/\.?0+$/, "");
  return /^\d{1,12}(?:\.\d{1,16})?$/.test(text) && Number(text) > 0 && text !== row.shares ? text : null;
}
