import { expect, it } from "vitest";
import { sessionLine } from "./session-line";

it("draws the New York session on Nairobi time", () => {
  const open = sessionLine(new Date("2026-12-16T17:00:00Z"));
  expect(open.text).toBe("New York is open until 00:00");
  expect(open.ticks.map(tick => tick.label)).toEqual(["12:00", "17:30", "00:00", "04:00"]);
  expect(open.now).toBeCloseTo(50);
});
it("uses the 13:00 close on early-close days", () => {
  expect(sessionLine(new Date("2026-12-24T17:00:00Z")).text).toBe("New York is open until 21:00");
  expect(sessionLine(new Date("2026-12-24T19:00:00Z")).text).toBe("New York closed at 21:00, after-hours until 04:00");
});
it("shifts one hour with New York summer time", () => {
  expect(sessionLine(new Date("2027-07-07T12:00:00Z")).text).toBe("New York opens at 16:30");
});
it("shows no position when the market is closed", () => {
  expect(sessionLine(new Date("2026-12-19T17:00:00Z"))).toMatchObject({ text: "New York is closed", now: null });
});
