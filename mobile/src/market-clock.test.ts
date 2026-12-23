import {expect, it} from "vitest";
import {duration} from "./format";
import {marketClock} from "./market-clock";

const at = (iso: string) => marketClock(new Date(iso));

it("counts down to the close while New York is open", () => {
  expect(at("2026-12-22T15:40:00Z")).toMatchObject({open: true, nairobi: "18:40", headline: "New York is open", detail: "Closes in 5h 20m"});
});
it("counts down to the next session, over holidays and weekends too", () => {
  expect(at("2026-12-23T08:21:00Z")).toMatchObject({open: false, nairobi: "11:21", headline: "New York is asleep", detail: "Before hours begin in 39m", position: null});
  expect(at("2026-12-23T13:00:00Z").detail).toBe("New York opens in 1h 30m");
  // Christmas Day is a Friday, so trading resumes on Monday 28 December.
  expect(at("2026-12-25T15:00:00Z").detail).toMatch(/ in 2d \d+h$/);
});
it("moves the Nairobi times with New York's daylight saving and early closes", () => {
  const times = (iso: string) => {const clock = at(iso); return [...clock.parts.map(part => part.from), clock.until];};
  expect(times("2026-12-22T15:00:00Z")).toEqual(["12:00", "17:30", "00:00", "04:00"]);
  expect(times("2026-07-08T15:00:00Z")).toEqual(["11:00", "16:30", "23:00", "03:00"]);
  expect(times("2026-12-24T15:00:00Z")).toEqual(["12:00", "17:30", "21:00", "04:00"]);
});
it("writes time left without zero parts", () => {
  expect([30_000, 39 * 60_000, 60 * 60_000, 51 * 3_600_000].map(duration)).toEqual(["1m", "39m", "1h 0m", "2d 3h"]);
});
