import {expect, it} from "vitest";
import {readPrice, sortByChange} from "./price";

const bar = (close: number, date: string) => ({close, asOf: date + "T05:00:00Z"});
const live = (over = {}) => ({symbol: "NVDA", price: 101, asOf: "2026-12-22T16:40:00Z", previousClose: 100, previousCloseAsOf: "2026-12-21T05:00:00Z", feed: "iex", marketEvidence: {feed: "iex"}, ...over});
const completed = (over = {}) => ({symbol: "NVDA", price: 104, change: 4, changePercent: 4, date: "2026-12-22", volume: 1, source: "Completed SIP session" as const, ...over});
const at = (iso: string) => new Date(iso);

it("shows today's move during regular hours", () => {
  const price = readPrice("NVDA", live(), completed({date: "2026-12-21"}), at("2026-12-22T16:42:00Z"));
  expect(price).toEqual({price: 101, changePercent: expect.closeTo(1), asOf: "2026-12-22T16:40:00Z", closeDate: null, current: true});
});
it("shows the last full session before New York opens", () => {
  const quote = live({price: 107, asOf: "2026-12-23T12:00:00Z", previousClose: 104, marketEvidence: {feed: "delayed_sip", dailyBar: bar(104, "2026-12-22"), previousDailyBar: bar(100, "2026-12-21")}});
  expect(readPrice("NVDA", quote, completed(), at("2026-12-23T12:05:00Z"))).toEqual({price: 104, changePercent: expect.closeTo(4), asOf: null, closeDate: "2026-12-22", current: false});
});
it("shows Friday's close at the weekend", () => {
  const quote = live({asOf: "2026-12-18T20:59:00Z", marketEvidence: {feed: "iex", dailyBar: bar(50, "2026-12-18"), previousDailyBar: bar(40, "2026-12-17")}});
  expect(readPrice("NVDA", quote, undefined, at("2026-12-19T11:00:00Z"))).toMatchObject({price: 50, changePercent: expect.closeTo(25), closeDate: "2026-12-18"});
});
it("uses the saved close when there is no live quote", () => {
  expect(readPrice("NVDA", undefined, completed(), at("2026-12-23T12:05:00Z"))).toEqual({price: 104, changePercent: 4, asOf: null, closeDate: "2026-12-22", current: false});
});
it("never pairs a live price with a completed session's move", () => {
  expect(readPrice("NVDA", live({previousClose: null}), completed(), at("2026-12-23T12:05:00Z"))).toMatchObject({price: 104, changePercent: 4, closeDate: "2026-12-22"});
});
it("keeps an older price but claims no move for it", () => {
  expect(readPrice("NVDA", undefined, completed({date: "2026-12-18"}), at("2026-12-23T12:05:00Z"))).toEqual({price: 104, changePercent: null, asOf: null, closeDate: "2026-12-18", current: false});
  expect(readPrice("NVDA", undefined, completed({date: "2026-12-21"}), at("2026-12-22T16:42:00Z"))).toMatchObject({price: 104, changePercent: null, closeDate: "2026-12-21"});
});
it("invents nothing when no price is usable", () => {
  const empty = {price: null, changePercent: null, asOf: null, closeDate: null, current: false};
  expect(readPrice("NVDA", undefined, undefined, at("2026-12-22T16:42:00Z"))).toEqual(empty);
  expect(readPrice("NVDA", live({asOf: "2026-12-10T16:40:00Z"}), undefined, at("2026-12-22T16:42:00Z"))).toEqual(empty);
  expect(readPrice("NVDA", live({symbol: "AMD"}), undefined, at("2026-12-22T16:42:00Z"))).toEqual(empty);
});
it("sorts the biggest gain first and missing moves last", () => {
  const row = (id: string, changePercent: number | null) => ({id, price: {price: 1, changePercent, asOf: null, closeDate: null, current: false}});
  const rows = [row("none", null), row("down", -3), row("up", 5), row("flat", 0)];
  expect(sortByChange(rows).map(item => item.id)).toEqual(["up", "flat", "down", "none"]);
  expect(rows[0]!.id).toBe("none");
});
