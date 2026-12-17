import { expect, it } from "vitest";
import { freshReasons } from "./overview-reference";

it("keeps only stocks with something to read, newest first", () => {
  const tag = (symbol: string, kind: "sec" | "news" | "none" | "unknown", at: string | null) => ({ symbol, kind, at, label: "", detail: "" });
  const tags = { A: tag("A", "none", null), B: tag("B", "sec", "2026-12-15"), C: tag("C", "news", "2026-12-16T10:00:00Z"), D: tag("D", "unknown", null), E: tag("E", "news", "2026-12-15T10:00:00Z") };
  expect(freshReasons(tags).map(item => item.symbol)).toEqual(["C", "E", "B"]);
});
