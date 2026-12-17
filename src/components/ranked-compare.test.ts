import { expect, it } from "vitest";
import { bestOf } from "./ranked-compare";

it("marks a best value only when one clearly wins", () => {
  expect(bestOf([1, 3, null])).toBe(3);
  expect(bestOf([20, 8, 14], true)).toBe(8);
  expect(bestOf([5, 5])).toBeNull();
  expect(bestOf([5, null])).toBeNull();
});
