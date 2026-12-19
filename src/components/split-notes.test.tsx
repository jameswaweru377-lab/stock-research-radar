import { describe, expect, it } from "vitest";
import { barDay, placeSplits, splitAgo, splitMeaning } from "./split-notes";
import type { SplitEvent } from "../lib/market/split-history";

const nvda: SplitEvent[] = [
  { date: "2021-07-20", kind: "forward", newRate: 4, oldRate: 1, label: "4-for-1 split" },
  { date: "2024-06-10", kind: "forward", newRate: 10, oldRate: 1, label: "10-for-1 split" },
];

describe("split tags", () => {
  it("works back the real traded prices either side of the split", () => {
    // Split-adjusted closes: 120.8 the day before the 10-for-1 split, 121.79 on the day.
    const [mark] = placeSplits([nvda[1]], ["2024-06-07", "2024-06-10"], [120.8, 121.79]);
    expect(mark.at).toBe(1);
    expect(mark.before).toBeCloseTo(1208);
    expect(mark.after).toBeCloseTo(121.79);
  });
  it("undoes later splits too for an older split", () => {
    const [mark] = placeSplits(nvda, ["2021-07-19", "2021-07-20"], [18.75, 18.8]).filter(m => m.split.date === "2021-07-20");
    expect(mark.before).toBeCloseTo(750);
    expect(mark.after).toBeCloseTo(188);
  });
  it("shows no prices on weekly or monthly candles, and none on raw charts are scaled", () => {
    const [monthly] = placeSplits([nvda[1]], ["2024-06-03", "2024-07-01"], [120, 125]);
    expect(monthly.at).toBe(0);
    expect(monthly.before).toBeNull();
    const [raw] = placeSplits([nvda[1]], ["2024-06-07", "2024-06-10"], [1208, 121.79], false);
    expect(raw.before).toBeCloseTo(1208);
  });
  it("leaves out splits outside the drawn period", () => {
    expect(placeSplits(nvda, ["2025-01-02", "2025-01-03"], [140, 141])).toEqual([]);
  });
  it("reads midnight-UTC daily bars as their own trading day", () => {
    expect(barDay("2024-06-10T00:00:00Z")).toBe("2024-06-10");
    expect(barDay("2024-06-10T04:00:00Z")).toBe("2024-06-10");
    expect(barDay("2024-06-10")).toBe("2024-06-10");
  });
  it("says how long ago in plain words", () => {
    expect(splitAgo("2026-12-14", "2026-12-19")).toBe("5 days ago");
    expect(splitAgo("2026-12-19", "2026-12-19")).toBe("today");
    expect(splitAgo("2026-06-10", "2026-12-19")).toBe("6 months ago");
    expect(splitAgo("2024-06-10", "2026-12-19")).toBe("2 years ago");
  });
  it("explains each kind of split in one line", () => {
    expect(splitMeaning(nvda[1])).toBe("Every share became 10, so the price dropped to match. Owners lost nothing.");
    expect(splitMeaning({ date: "2024-09-10", kind: "reverse", newRate: 1, oldRate: 10, label: "1-for-10 reverse split" })).toContain("Every 10 shares became 1");
  });
});
