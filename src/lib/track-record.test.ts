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
  const ranked = trackRecord.find(row => row.name.startsWith("Ranked, the list"))!;
  expect(ranked.verdict).toBe("weak");
});
