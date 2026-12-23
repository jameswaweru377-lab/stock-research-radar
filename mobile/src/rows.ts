import {businessKind, businessKinds} from "@radar/business-color";
import {shortCompanyName} from "@radar/market/company-name";
import type {Listed, Quotes} from "./api";
import {commonLabel, priceTime} from "./format";
import {readPrice} from "./price";
import type {Row} from "./ui/StockRow";

/** Prices for a set of stocks. Until ready, a missing price is still on its way. */
export type Prices = {quotes: Quotes; at: Date; ready: boolean};

export function quoteRow(symbol: string, prices: Prices | null, today: string, name?: string): Row {
  const quotes = prices?.quotes, company = quotes?.companies[symbol], price = readPrice(symbol, quotes?.live[symbol], quotes?.completed[symbol], prices?.at ?? new Date());
  return {symbol, name: shortCompanyName(company?.name ?? name ?? symbol), sector: company?.sector ?? null, price, note: priceTime(price, new Date(today)), loading: price.price === null && !prices?.ready};
}
export function listedRow(item: Listed, today: string): Row {
  return {symbol: item.symbol, name: shortCompanyName(item.name), sector: item.sector, price: item.price, note: priceTime(item.price, new Date(today))};
}
/** Says the time most prices share once, above the rows. Rows keep their own time only when it differs. */
export function shareTime(rows: Row[]): {when: string | null; rows: Row[]} {
  const when = commonLabel(rows.map(row => row.note));
  return {when, rows: rows.map(row => ({...row, note: row.note === when ? null : row.note}))};
}
export const kindName = (row: Row) => businessKinds[businessKind(row.symbol, row.sector)];
/** The biggest moves either way. A stock with no move for this session is left out, never counted as zero. */
export const biggestMoves = (rows: Row[], count: number) => rows.filter(row => row.price.changePercent)
  .sort((a, b) => Math.abs(b.price.changePercent!) - Math.abs(a.price.changePercent!) || a.symbol.localeCompare(b.symbol)).slice(0, count);
