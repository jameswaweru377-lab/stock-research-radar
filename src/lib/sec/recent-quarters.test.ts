import { describe, expect, it } from "vitest";
import { fourQuarters, fourQuartersYearEarlier, standaloneQuarters } from "./recent-quarters";
import type { SecFinancialFact } from "./types";

const f = (start: string, end: string, value: number, form = "10-Q", filed = end, unit = "USD"): SecFinancialFact => ({ metric: "revenue", label: "Revenue", taxonomy: "us-gaap", tag: "Revenues", unit, value,
  start, end, filed, form, fiscalYear: null, fiscalPeriod: null, accession: null, frame: null, sourceUrl: "https://www.sec.gov/" + filed });
// NVIDIA's fiscal years in billions: FY2025, FY2026 and three quarters of FY2027.
const revenue = [
  f("2024-01-29", "2025-01-26", 130.497, "10-K", "2025-02-26"), f("2024-01-29", "2024-04-28", 26.044), f("2024-04-29", "2024-07-28", 30.04), f("2024-07-29", "2024-10-27", 35.082),
  f("2024-01-29", "2024-07-28", 56.084),
  f("2025-01-27", "2026-01-25", 215.938, "10-K", "2026-02-25"), f("2025-01-27", "2025-04-27", 44.062), f("2025-04-28", "2025-07-27", 46.743), f("2025-07-28", "2025-10-26", 57.006),
  f("2026-01-26", "2026-04-26", 81.62), f("2026-04-27", "2026-07-26", 96.22), f("2026-07-27", "2026-10-25", 115.84),
];

describe("recent quarters", () => {
  it("adds each fourth quarter as the full year less its first three quarters", () => {
    const quarters = standaloneQuarters({ revenue }, "revenue");
    expect(quarters.map(q => q.end)).toEqual(["2024-04-28", "2024-07-28", "2024-10-27", "2025-01-26", "2025-04-27", "2025-07-27", "2025-10-26", "2026-01-25", "2026-04-26", "2026-07-26", "2026-10-25"]);
    const q4 = quarters.find(q => q.end === "2026-01-25")!;
    expect(q4).toMatchObject({ start: "2025-10-27", derived: true });
    expect(q4.value).toBeCloseTo(68.127);
  });
  it("sums the latest four quarters and the same span a year earlier", () => {
    const now = fourQuarters({ revenue }, "revenue")!;
    expect(now).toMatchObject({ start: "2025-10-27", end: "2026-10-25", derivedQuarters: 1 });
    expect(now.value).toBeCloseTo(361.807);
    const before = fourQuartersYearEarlier({ revenue }, "revenue", now.end)!;
    expect(before.end).toBe("2025-10-26");
    expect(before.value).toBeCloseTo(187.142);
  });
  it("gives nothing when a quarter is missing or only half-year totals exist", () => {
    expect(fourQuarters({ revenue: revenue.filter(r => r.end !== "2026-07-26") }, "revenue")).toBeNull();
    expect(standaloneQuarters({ revenue: [f("2025-01-27", "2026-01-25", 200, "10-K"), f("2025-01-27", "2025-07-27", 90)] }, "revenue")).toEqual([]);
    expect(fourQuarters({}, "revenue")).toBeNull();
  });
  it("ignores other currencies and non-periodic forms", () => {
    expect(standaloneQuarters({ revenue: [f("2026-01-26", "2026-04-26", 5, "10-Q", "2026-05-01", "EUR"), f("2026-01-26", "2026-04-26", 5, "8-K")] }, "revenue")).toEqual([]);
  });
});
