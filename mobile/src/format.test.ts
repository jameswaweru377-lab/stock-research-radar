import {expect, it} from "vitest";
import {bigMoney, commonLabel, dateText, money, percent, priceTime, rangeLabel} from "./format";

const price = (over = {}) => ({price: 1, changePercent: 1, asOf: null, closeDate: null, current: false, ...over});
const now = new Date(2026, 11, 23, 18, 40);

it("writes prices", () => {
  expect([1041.3, 184.2, 0.4567, 0, null].map(money)).toEqual(["$1,041.30", "$184.20", "$0.4567", "Unavailable", "Unavailable"]);
});
it("signs every move", () => {
  expect([2.4, -1.14, 0, -0.001, 1180.4, null].map(percent)).toEqual(["+2.40%", "−1.14%", "0.00%", "0.00%", "+1,180.40%", "Unavailable"]);
});
it("shortens company values", () => {
  expect([4.52e12, 318.7e9, 45.2e6, 900, null].map(bigMoney)).toEqual(["$4.52 trillion", "$318.7 billion", "$45.2 million", "$900", "Unavailable"]);
});
it("says when a price is from", () => {
  expect(priceTime(price({closeDate: "2026-12-22"}), now)).toBe("Tuesday’s close");
  expect(priceTime(price({closeDate: "2026-12-11"}), now)).toBe("close on 11 December");
  expect(priceTime(price({asOf: new Date(2026, 11, 23, 9, 5).toISOString()}), now)).toBe("09:05");
  expect(priceTime(price({asOf: new Date(2026, 11, 22, 23, 5).toISOString()}), now)).toBe("22 December, 23:05");
  expect(priceTime(price(), now)).toBeNull();
});
it("finds the time most prices share", () => {
  expect(commonLabel(["a", "b", "b", null, null, null])).toBe("b");
  expect(commonLabel([null])).toBeNull();
});
it("does not claim five years for a new listing", () => {
  const bars = (first: string) => [{timestamp: first + "T00:00:00Z", close: 1}, {timestamp: "2026-12-22T00:00:00Z", close: 2}];
  expect(rangeLabel("5Y", bars("2021-12-22"))).toBe("Past 5 years");
  expect(rangeLabel("5Y", bars("2026-12-10"))).toBe("Since 10 December 2026");
  expect(rangeLabel("1W", bars("2026-12-15"))).toBe("Past week");
  expect(rangeLabel("1D", bars("2026-12-21"))).toBe("Last session");
  expect(rangeLabel("6M", [])).toBe("Past 6 months");
  expect(dateText("2026-12-10", true)).toBe("10 December 2026");
});
it("says when a day is measured from its own open", () => {
  const minute = (at: string) => ({timestamp: at, close: 1});
  expect(rangeLabel("1D", [minute("2026-12-22T14:30:00Z"), minute("2026-12-22T20:59:00Z")])).toBe("Since open");
});
