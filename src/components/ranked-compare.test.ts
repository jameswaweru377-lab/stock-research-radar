import { expect, it } from "vitest";
import { bestOf, figures } from "./ranked-compare";

it("marks a best value only when one clearly wins", () => {
  expect(bestOf([1, 3, null])).toBe(3);
  expect(bestOf([20, 8, 14], true)).toBe(8);
  expect(bestOf([5, 5])).toBeNull();
  expect(bestOf([5, null])).toBeNull();
});

it("labels the comparison trend as excluding the ranking month", () => {
  const trend = figures.find(row => row.label === "11 months before ranking month");
  expect(trend?.show(50)).toBe("+50%");
  expect(trend?.show(null)).toBe("—");
});
