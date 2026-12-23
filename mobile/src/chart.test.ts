import {expect, it} from "vitest";
import {barsFor, nearest, points, rangeChange, thin, type Bar} from "./chart";

const daily = (count: number, end = "2026-12-22"): Bar[] => Array.from({length: count}, (_, i) => ({timestamp: new Date(Date.parse(end + "T00:00:00Z") - (count - 1 - i) * 86_400_000).toISOString(), close: 100 + i}));

it("measures a week from the close before its five sessions", () => {
  const bars = daily(30);
  expect(barsFor("1W", bars, [])).toEqual(bars.slice(-6));
});
it.each([["6M", "2026-06-22"], ["1Y", "2025-12-22"], ["5Y", "2021-12-22"]] as const)("starts %s on the calendar date", (range, start) => {
  expect(barsFor(range, daily(2500), [])[0]!.timestamp.slice(0, 10)).toBe(start);
});
it("keeps a month-end date inside the shorter month", () => {
  expect(barsFor("6M", daily(400, "2026-08-31"), [])[0]!.timestamp.slice(0, 10)).toBe("2026-02-28");
});
it("draws what a newly listed stock has", () => {
  const bars = daily(8);
  expect(barsFor("5Y", bars, [])).toEqual(bars);
  expect(barsFor("5Y", [], [])).toEqual([]);
});
it("measures one day from the previous close", () => {
  const day = [{timestamp: "2026-12-22T14:30:00Z", close: 120}, {timestamp: "2026-12-22T20:59:00Z", close: 126}];
  expect(barsFor("1D", daily(3), day)).toEqual([daily(3)[1], ...day]);
  expect(barsFor("1D", [], day)).toEqual(day);
  expect(barsFor("1D", daily(3), [])).toEqual([]);
});
it("reports no change without two prices", () => {
  expect(rangeChange([])).toBeNull();
  expect(rangeChange(daily(1))).toBeNull();
  expect(rangeChange([{timestamp: "a", close: 100}, {timestamp: "b", close: 110}])).toBeCloseTo(10);
});
it("centres a flat price", () => {
  expect(points([{timestamp: "a", close: 5}, {timestamp: "b", close: 5}], 200, 100)).toEqual([{x: 0, y: 50}, {x: 200, y: 50}]);
  expect(points([], 200, 100)).toEqual([]);
});
it("puts the highest price at the top", () => {
  expect(points([{timestamp: "a", close: 1}, {timestamp: "b", close: 3}, {timestamp: "c", close: 2}], 200, 100)).toEqual([{x: 0, y: 100}, {x: 100, y: 0}, {x: 200, y: 50}]);
});
it("thins a long history without losing its ends or extremes", () => {
  const bars = daily(2500).map((bar, i) => ({...bar, close: i === 777 ? 9999 : i === 1333 ? 1 : 100 + i % 7}));
  const few = thin(bars, 180);
  expect(few.length).toBeLessThanOrEqual(180);
  for (const i of [0, 777, 1333, 2499]) expect(few).toContain(bars[i]);
  expect(few.map(bar => bar.timestamp)).toEqual(few.map(bar => bar.timestamp).sort());
  expect(thin(daily(10), 180)).toEqual(daily(10));
});
it("keeps a dragged finger on the chart", () => {
  expect([-50, 0, 49, 51, 200, 900].map(x => nearest(x, 200, 3))).toEqual([0, 0, 0, 1, 2, 2]);
  expect(nearest(10, 0, 3)).toBe(0);
});
