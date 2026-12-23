import {expect, it} from "vitest";
import {parseRecent, withRecent} from "./recent";

it("keeps the eight stocks opened last, each once", () => {
  expect(withRecent(["A", "B", "C"], "C")).toEqual(["C", "A", "B"]);
  expect(withRecent([..."ABCDEFGH"], "Z")).toEqual(["Z", ..."ABCDEFG"]);
});
it("starts empty when the saved list is missing or damaged", () => {
  expect([null, "{", "{}", "[1]"].map(parseRecent)).toEqual([[], [], [], []]);
  expect(parseRecent('["NVDA"]')).toEqual(["NVDA"]);
});
