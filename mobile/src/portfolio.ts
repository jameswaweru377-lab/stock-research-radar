import {currentHoldings, type AccountDay} from "@radar/holdings-account";
import {shortCompanyName} from "@radar/market/company-name";
import {exactHoldingTicker, holdingQuoteSymbols, type DelayedPortfolioMark, type PortfolioCompletedChange} from "@radar/portfolio-delayed";
import {holdingMarketQuote, summarizeHoldingMarket} from "@radar/portfolio-holdings-market";
import type {Company} from "./api";
import {shareCount} from "./format";
import type {Row} from "./ui/StockRow";

export type HoldingPrices = {marks: Record<string, DelayedPortfolioMark>; completed?: PortfolioCompletedChange; at: number};
export type HoldingRow = Row & {cents: number | null; canOpen: boolean};

export const holdingSymbols = (day: AccountDay) => holdingQuoteSymbols(currentHoldings(day, day.removed).rows.map(row => row.label));

/** Values the saved holdings with the website's own calculation. The same ticker in two accounts becomes one row.
 * prices is null while they are on their way. */
export function valueHoldings(day: AccountDay, prices: HoldingPrices | null, companies: Record<string, Company>) {
  const held = currentHoldings(day, day.removed).rows, marks = prices?.marks ?? {}, now = prices?.at ?? 0, groups = new Map<string, typeof held>();
  for (const row of held) {
    // Only an exact ticker is the same holding in every account.
    const key = exactHoldingTicker(row.label) ? row.label : JSON.stringify([row.account, row.label]);
    groups.set(key, [...groups.get(key) ?? [], row]);
  }
  const rows = [...groups].map(([key, parts]): HoldingRow => {
    const label = parts[0]!.label, company = Object.hasOwn(companies, label) ? companies[label] : undefined;
    const quotes = parts.flatMap(part => holdingMarketQuote(part, marks, now, prices?.completed) ?? []), quote = quotes[0];
    const known = parts.flatMap(part => part.shares === null ? [] : [Number(part.shares)]), before = quote?.mark.previousClose;
    const closed = quote && "closeSession" in quote ? quote.closeSession ?? null : null;
    return {
      key, symbol: label, name: shortCompanyName(company?.name ?? label), sector: company?.sector ?? null, note: null, loading: !prices, canOpen: exactHoldingTicker(label) !== null,
      about: known.length ? `${shareCount(known.reduce((sum, count) => sum + count, 0))} shares${known.length < parts.length ? ", some unknown" : ""}` : "Shares unknown",
      cents: quote ? quotes.reduce((sum, item) => sum + item.valueCents, 0) : null,
      price: {price: quote?.mark.price ?? null, changePercent: quote && before ? (quote.mark.price / before - 1) * 100 : null, asOf: quote && !closed ? quote.mark.asOf : null, closeDate: closed, current: Boolean(quote && !closed)},
    };
  }).sort((a, b) => (b.cents ?? -1) - (a.cents ?? -1) || a.name.localeCompare(b.name));
  return {rows, ...summarizeHoldingMarket(held, marks, now, prices?.completed)};
}
