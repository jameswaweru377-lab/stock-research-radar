import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkPackage } from "./check-history-package.mjs";

function make(bars, entries) {
  const dir = mkdtempSync(join(tmpdir(), "hist-"));
  writeFileSync(join(dir, "chunk-01.json.gz"), gzipSync(JSON.stringify({ bars })));
  writeFileSync(join(dir, "index.json"), JSON.stringify({ symbols: entries }));
  return dir;
}
const good = [["2011-01-03", 1, 2, 1, 2], ["2011-01-04", 2, 3, 2, 3]];
const entry = { chunk: "chunk-01.json.gz", first: "2011-01-03", last: "2011-01-04", rows: 2 };

describe("checkPackage", () => {
  it("accepts a good package", () => {
    expect(checkPackage(make({ AAA: good }, { AAA: entry })).errors).toEqual([]);
  });
  it("flags unsorted dates, bad prices and a symbol missing from the chunks", () => {
    const bad = [good[1], good[0], ["2011-01-05", 1, 0.5, 2, 1]];
    const e = checkPackage(make({ AAA: bad }, { AAA: { ...entry, rows: 3 }, BBB: entry })).errors.join("|");
    expect(e).toContain("not sorted");
    expect(e).toContain("bad row");
    expect(e).toContain("BBB: in index but in no chunk");
  });
});
