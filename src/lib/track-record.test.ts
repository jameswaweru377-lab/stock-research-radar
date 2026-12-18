import { expect, it } from "vitest";
import { trackRecord, verdictLabels } from "./track-record";

it("every row has a plain verdict and says where it is used", () => {
  for (const row of trackRecord) {
    expect(Object.keys(verdictLabels)).toContain(row.verdict);
    expect(row.result.length).toBeGreaterThan(20);
    expect(row.usedOnSite.length).toBeGreaterThan(0);
  }
});

it("does not call Ranked proven", () => {
  const lists = trackRecord.filter(row => row.name.startsWith("Ranked list"));
  expect(lists).toHaveLength(2);
  for (const row of lists) expect(row.verdict).toBe("weak");
});

it("every row says what the confidence means and when it is checked next", () => {
  for (const row of trackRecord) {
    expect(row.sure.length).toBeGreaterThan(0);
    expect(row.next.length).toBeGreaterThan(0);
  }
});

it("shows the automatic drift-test result on its card", () => {
  const row = trackRecord.find(r => r.name === "After a big good results day");
  expect(row?.result).toContain("1,446 jumps");
  expect(row?.verdict).toBe("none");
});
