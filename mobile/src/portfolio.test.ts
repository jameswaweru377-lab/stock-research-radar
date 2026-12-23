import {summarizeHoldingMarket} from "@radar/portfolio-holdings-market";
import {holdingRemovalKey} from "@radar/personal-holdings-removals";
import {expect, it} from "vitest";
import {cash, moveDay, shareCount} from "./format";
import {holdingSymbols, valueHoldings, type HoldingPrices} from "./portfolio";

const row = (account: string, label: string, shares: string | null) => ({account, label, shares, valueCents: 100});
const day = {day: "2026-12-20", rows: [row("One", "AAA", "1.5"), row("Two", "AAA", "2"), row("One", "BBB", "3"), row("One", "Some fund", "4"), row("One", "OLD", "9")], removed: [holdingRemovalKey(row("One", "OLD", "9"))], updatedAt: "2026-12-20T10:00:00Z"};
// 13:00 in Nairobi on a Wednesday: New York is closed, so Tuesday's close counts.
const prices: HoldingPrices = {marks: {}, at: Date.parse("2026-12-23T10:00:00Z"), completed: {session: "2026-12-22", changes: {}, closes: {AAA: {close: 110, previousClose: 100}, BBB: {close: 20}}, source: "test", adjustmentMethod: "split"}};

it("matches the website's total for the same holdings and prices", () => {
  const value = valueHoldings(day, prices, {AAA: {name: "Alpha Inc.", sector: null}});
  expect(value).toMatchObject(summarizeHoldingMarket(day.rows.slice(0, 4), {}, prices.at, prices.completed));
  expect(value).toMatchObject({marketCents: 44_500, dailyCents: 3_500, positions: 4, priced: 3, compared: 2, closeSession: "2026-12-22"});
  expect(holdingSymbols(day)).toEqual(["AAA", "BBB"]);
});
it("joins the same ticker across accounts and keeps unpriced holdings visible", () => {
  const {rows} = valueHoldings(day, prices, {});
  expect(rows.map(item => [item.symbol, item.about, item.cents, item.canOpen])).toEqual([["AAA", "3.5 shares", 38_500, true], ["BBB", "3 shares", 6_000, true], ["Some fund", "4 shares", null, false]]);
  expect(rows[0]!.price.changePercent).toBeCloseTo(10);
  expect(rows[1]!.price.changePercent).toBeNull();
});
it("tells loading from unavailable, and unknown shares from none", () => {
  expect(valueHoldings(day, null, {}).rows.every(item => item.loading && item.cents === null)).toBe(true);
  expect(valueHoldings(day, {marks: {}, at: prices.at}, {})).toMatchObject({marketCents: null, dailyCents: null, rows: [{loading: false}, {}, {}]});
  expect(valueHoldings({...day, rows: [row("One", "AAA", null)], removed: []}, prices, {}).rows[0]).toMatchObject({about: "Shares unknown", cents: null});
});
it("writes money, share counts and days", () => {
  expect([cash(123_456, null), cash(-50, null, true), cash(50, null, true), cash(0, null, true), cash(100_000, 129.5), cash(null, 129.5)]).toEqual(["$1,234.56", "−$0.50", "+$0.50", "$0.00", "KES 129,500", "Unavailable"]);
  expect([shareCount(20.6), shareCount(100), shareCount(1234.567), shareCount(0.004), shareCount(0)]).toEqual(["20.6", "100", "1,234.57", "<0.01", "0"]);
  const now = new Date(2026, 11, 23, 13);
  expect([moveDay("2026-12-22", null, now), moveDay("2026-12-01", null, now), moveDay(null, now.toISOString(), now), moveDay(null, new Date(2026, 11, 22, 23).toISOString(), now)]).toEqual(["on Tuesday", "on 1 December", "today", "on 22 December"]);
});
