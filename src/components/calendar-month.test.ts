import { expect, it } from "vitest";
import { monthDays } from "./calendar-month";

it("covers whole Monday-to-Friday weeks", () => {
  const january = monthDays("2027-01");
  expect(january[0]).toBe("2026-12-28"); expect(january.at(-1)).toBe("2027-01-29"); expect(january).toHaveLength(25);
  // May 2027 starts on a Saturday, so its first weekday row starts on Monday 3 May.
  expect(monthDays("2027-05")[0]).toBe("2027-05-03"); expect(monthDays("2027-05").at(-1)).toBe("2027-06-04");
  expect(monthDays("2026-12")).toContain("2026-12-31");
});
