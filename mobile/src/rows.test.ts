import {expect, it} from "vitest";
import {biggestMoves, quoteRow, shareTime, type Prices} from "./rows";

const at = new Date("2026-12-23T09:00:00Z"), today = at.toDateString();
const close = (symbol: string, changePercent: number | null, date = "2026-12-22") => ({symbol, price: 10, change: null, changePercent, date, volume: 1, source: "Completed SIP session" as const});
const prices = (ready: boolean, ...quotes: ReturnType<typeof close>[]): Prices => ({ready, at, quotes: {live: {}, companies: {COST: {name: "Costco Wholesale Corporation", sector: "Retail"}}, completed: Object.fromEntries(quotes.map(quote => [quote.symbol, quote]))}});

it("tells a price on its way apart from an unavailable one", () => {
  expect(quoteRow("COST", null, today)).toMatchObject({name: "COST", loading: true, price: {price: null}});
  expect(quoteRow("COST", prices(false), today)).toMatchObject({name: "Costco Wholesale", loading: true});
  expect(quoteRow("COST", prices(false, close("COST", 1)), today)).toMatchObject({loading: false, price: {price: 10, changePercent: 1}});
  expect(quoteRow("COST", prices(true), today)).toMatchObject({loading: false, price: {price: null}});
});
it("states the shared time once and keeps the odd one out", () => {
  const all = prices(true, close("A", 1), close("B", 2), close("C", 3, "2026-12-08"));
  const {when, rows} = shareTime(["A", "B", "C"].map(symbol => quoteRow(symbol, all, today)));
  expect(when).toBe("Tuesday’s close");
  expect(rows.map(row => row.note)).toEqual([null, null, "close on 8 December"]);
});
it("picks the biggest moves either way and skips stocks without one", () => {
  const all = prices(true, close("A", 1), close("B", -4), close("C", null), close("D", 0), close("E", 2));
  expect(biggestMoves(["A", "B", "C", "D", "E", "F"].map(symbol => quoteRow(symbol, all, today)), 2).map(row => row.symbol)).toEqual(["B", "E"]);
});
