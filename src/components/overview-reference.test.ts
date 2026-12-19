import { describe, expect, it } from "vitest";
import { freshReasons, scoreLabels } from "./overview-reference";

it("keeps only stocks with something to read, newest first", () => {
  const tag = (symbol: string, kind: "sec" | "news" | "none" | "unknown", at: string | null) => ({ symbol, kind, at, label: "", detail: "" });
  const tags = { A: tag("A", "none", null), B: tag("B", "sec", "2026-12-15"), C: tag("C", "news", "2026-12-16T10:00:00Z"), D: tag("D", "unknown", null), E: tag("E", "news", "2026-12-15T10:00:00Z") };
  expect(freshReasons(tags).map(item => item.symbol)).toEqual(["C", "E", "B"]);
});

describe("Best scores labels", () => {
  it("adds a decimal only when whole numbers would tie", () => {
    expect(scoreLabels([100, 99.91, 99.82, 99.73, 99.64])).toEqual(["100.0", "99.9", "99.8", "99.7", "99.6"]);
    expect(scoreLabels([98, 91, 87, undefined])).toEqual(["98", "91", "87", "—"]);
    expect(scoreLabels([100, 100, 100])).toEqual(["100 · #1", "100 · #2", "100 · #3"]);
  });
});
