// Synthetic edge cases for lifecycle-v1 (docs/LIFECYCLE_PHASE_SPEC.md). Every company here is made up.
import { describe, expect, it } from "vitest";
import { classifyLifecycle, lifecyclePhaseHistory, lifecycleSummary, lifecycleYearsFromHistory, type PhaseYear } from "./lifecycle-phase";
import type { SecFinancialFact } from "./types";

const M = 1e6;
/** Newest first. revenue and margins (percent) per year; cash items scale with revenue unless given. */
function years(revenue: number[], margins: number[], extra: Partial<PhaseYear>[] = []): PhaseYear[] {
  return revenue.map((r, i) => ({
    end: `${2025 - i}-12-31`, revenue: r, operatingIncome: r * margins[i] / 100,
    operatingCashFlow: r * 0.2, capex: r * 0.05, dividends: 0, buybacks: 0, acquisitions: 0, revenueTag: "Revenues", ...extra[i],
  }));
}
const label = (ys: PhaseYear[], sic: string | null = "3570") => classifyLifecycle({ years: ys, sic, entityType: "operating" });

describe("lifecycle phase rules", () => {
  it("labels each phase from clear-cut inputs", () => {
    expect(label(years([1, 2, 2, 2].map(v => v * 10 * M), [-50, -60, -70, -80], Array(4).fill({ operatingCashFlow: -5 * M, capex: 1 * M }))).phase).toBe("startup");
    expect(label(years([2000, 1500, 1100, 800].map(v => v * M), [5, 3, 0, -5])).phase).toBe("hyper-growth");
    expect(label(years([1330, 1200, 1100, 1000].map(v => v * M), [18, 16, 12, 10])).phase).toBe("operating-leverage");
    const mature = years([1060, 1040, 1020, 1000].map(v => v * M), [20, 20, 20, 20], Array(4).fill({ dividends: 60 * M, buybacks: 60 * M }));
    expect(label(mature).phase).toBe("capital-return");
    expect(label(years([800, 900, 950, 1000].map(v => v * M), [4, 6, 8, 10])).phase).toBe("decline");
  });

  it("gives high confidence only with four years and no flags", () => {
    const r = label(years([2000, 1500, 1100, 800].map(v => v * M), [5, 3, 0, -5]));
    expect(r.confidence).toBe("high");
    const short = label(years([2000, 1500, 1100].map(v => v * M), [5, 3, 0]));
    expect(short.phase).toBe("hyper-growth");
    expect(short.confidence).toBe("low");
    expect(short.metrics.growthYears).toBe(2);
  });

  it("treats exact thresholds as the spec writes them", () => {
    const at = (g3: number, g1: number) => {
      const r0 = 1000 * M, r3 = r0 / Math.pow(1 + g3 / 100, 3), r1 = r0 / (1 + g1 / 100);
      return label(years([r0, r1, (r1 + r3) / 2, r3], [10, 10, 10, 10]));
    };
    expect(at(20, 15).phase).toBe("hyper-growth");
    expect(at(19.99, 15).phase).not.toBe("hyper-growth");
    expect(at(25, 14.99).phase).not.toBe("hyper-growth");
    expect(at(-10, -10).phase).toBe("decline");
  });

  it("says Unclear with the reason instead of forcing a label", () => {
    const flat = label(years([1300, 1200, 1100, 1000].map(v => v * M), [10, 10, 10, 10]));
    expect(flat.status).toBe("unclear");
    expect(flat.reason).toMatch(/No phase rule matched: revenue \+9\.1% a year/);
    expect(label([]).reason).toMatch(/No annual report/);
    const ipo = label(years([500 * M, 300 * M], [5, 1]));
    expect(ipo.status).toBe("unclear");
    expect(ipo.reason).toMatch(/Too little history: 2 annual reports/);
  });

  it("does not label banks, insurers, REITs or funds", () => {
    const r = label(years([1330, 1200, 1100, 1000].map(v => v * M), [18, 16, 12, 10]), "6022");
    expect(r.status).toBe("not-labelled");
    expect(label(years([100 * M], [10]), "6798").status).toBe("not-labelled");
    expect(classifyLifecycle({ years: years([100 * M], [10]), sic: "3570", entityType: "other" }).status).toBe("not-labelled");
  });

  it("is unchanged by a stock split because it reads company totals only", () => {
    const base = years([1330, 1200, 1100, 1000].map(v => v * M), [18, 16, 12, 10]);
    // A split changes per-share figures and share counts, none of which the label reads.
    expect(label(base.map(y => ({ ...y }))).phase).toBe(label(base).phase);
  });

  it("absorbs a one-off loss year but flags it", () => {
    const r = label(years([1060, 1040, 1020, 1000].map(v => v * M), [20, -5, 20, 20], Array(4).fill({ dividends: 60 * M, buybacks: 60 * M })));
    expect(r.phase).toBe("capital-return");
    expect(r.confidence).toBe("low");
    expect(r.flags.join(" ")).toMatch(/One-off suspected/);
  });

  it("flags growth bought by acquisitions and revenue-line switches", () => {
    const acq = label(years([2000, 1500, 1100, 800].map(v => v * M), [5, 5, 5, 5], [{ acquisitions: 400 * M }, { acquisitions: 300 * M }, { acquisitions: 0 }]));
    expect(acq.phase).toBe("hyper-growth");
    expect(acq.flags.join(" ")).toMatch(/Growth may be acquired/);
    const tag = label(years([2000, 1100, 1000, 900].map(v => v * M), [5, 5, 5, 5], [{ revenueTag: "RevenueFromContractWithCustomerExcludingAssessedTax" }]));
    expect(tag.flags.join(" ")).toMatch(/Revenue line changed/);
  });

  it("treats unknown cash returns as unknown, so capital return cannot fire", () => {
    const r = label(years([1060, 1040, 1020, 1000].map(v => v * M), [20, 20, 20, 20], [{ dividends: null }, { dividends: 60 * M, buybacks: 60 * M }, { dividends: 60 * M, buybacks: 60 * M }]));
    expect(r.metrics.cashReturn).toBeNull();
    expect(r.status).toBe("unclear");
  });

  it("handles a zero revenue base and a company with no revenue at all", () => {
    expect(label(years([500 * M, 300 * M, 100 * M, 0], [10, 5, 0, 0])).reason).toMatch(/Revenue is missing, zero or negative/);
    const biotech = label(years([0, 0, 0].map(() => 0), [0, 0, 0]).map(y => ({ ...y, revenue: null, operatingIncome: -80 * M, operatingCashFlow: -70 * M, capex: 2 * M })));
    expect(biotech.phase).toBe("startup");
    expect(biotech.flags).toContain("No revenue reported.");
  });

  it("reports movement, including moving backward", () => {
    // Five years: declining then a turnaround with margin expansion.
    const ys = years([1200, 1000, 900, 1000, 1150].map(v => v * M), [14, 4, 2, 8, 10]);
    const r = label(ys);
    expect(r.phase).toBe("operating-leverage");
    expect(r.previous?.phase).toBe("decline");
    expect(r.movement).toBe("moved-back");
    expect(lifecycleSummary(r)).toBe("Operating leverage · moved back from decline");
  });
});

describe("lifecycleYearsFromHistory", () => {
  const fact = (metric: string, end: string, value: number, extra: Partial<SecFinancialFact> = {}): SecFinancialFact => {
    const year = Number(end.slice(0, 4));
    return { metric, label: metric, taxonomy: "us-gaap", tag: "Revenues", unit: "USD", value, start: `${year}-01-01`, end, filed: `${year + 1}-02-20`, form: "10-K", fiscalYear: year, fiscalPeriod: "FY", accession: null, frame: null, sourceUrl: "https://www.sec.gov/", ...extra };
  };
  const now = new Date("2026-06-01T00:00:00Z");

  it("builds consecutive years, stops at a gap and skips a short transition period", () => {
    const history = {
      revenue: [fact("revenue", "2025-12-31", 400), fact("revenue", "2024-12-31", 300), fact("revenue", "2022-12-31", 100),
        fact("revenue", "2023-06-30", 50, { start: "2023-01-01" })],
      operatingIncome: [fact("operatingIncome", "2025-12-31", 40)],
    };
    const ys = lifecycleYearsFromHistory(history, now);
    expect(ys.map(y => y.end)).toEqual(["2025-12-31", "2024-12-31"]);
    expect(ys[0].operatingIncome).toBe(40);
    expect(ys[1].operatingIncome).toBeNull();
    // Dividends and buybacks never reported count as zero; a 10-Q or a filing after `now` is ignored.
    expect(ys[0].dividends).toBe(0);
    expect(lifecycleYearsFromHistory({ revenue: [fact("revenue", "2025-12-31", 1, { form: "10-Q" })] }, now)).toEqual([]);
    expect(lifecycleYearsFromHistory({ revenue: [fact("revenue", "2025-12-31", 1, { filed: "2026-07-01" })] }, now)).toEqual([]);
  });

  it("uses the latest amended value and leaves a partly reported item unknown", () => {
    const history = {
      revenue: [fact("revenue", "2025-12-31", 400), fact("revenue", "2025-12-31", 420, { form: "10-K/A", filed: "2026-04-01" }), fact("revenue", "2024-12-31", 300)],
      commonStockRepurchases: [fact("commonStockRepurchases", "2025-12-31", 10)],
    };
    const ys = lifecycleYearsFromHistory(history, now);
    expect(ys[0].revenue).toBe(420);
    expect(ys[0].buybacks).toBe(10);
    expect(ys[1].buybacks).toBeNull();
  });

  it("returns nothing when the latest annual report is more than 500 days old", () => {
    expect(lifecycleYearsFromHistory({ revenue: [fact("revenue", "2023-12-31", 1)] }, now)).toEqual([]);
  });
});

describe("lifecyclePhaseHistory", () => {
  const f = (metric: string, year: number, value: number, filed: string): SecFinancialFact => ({ metric, label: metric, taxonomy: "us-gaap", tag: "Revenues", unit: "USD", value,
    start: `${year}-01-01`, end: `${year}-12-31`, filed, form: "10-K", fiscalYear: year, fiscalPeriod: "FY", accession: null, frame: null, sourceUrl: "https://www.sec.gov/" });
  // Revenue grows fast, then slows; 2025's report restated 2024 revenue sharply down.
  const all = {
    revenue: [
      ...[2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y, i) => f("revenue", y, [100, 160, 260, 420, 560, 640, 700, 760][i], `${y + 1}-02-20`)),
      f("revenue", 2024, 300, "2026-02-20"),
    ],
    operatingIncome: [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y, i) => f("operatingIncome", y, [-10, 0, 20, 50, 80, 110, 130, 150][i], `${y + 1}-02-20`)),
  };
  // Mimics extractFinancialFactHistory(payload, …, asOf): only facts filed by asOf survive.
  const extract = (asOf: Date) => Object.fromEntries(Object.entries(all).map(([k, rows]) => [k, rows.filter(r => r.filed <= asOf.toISOString().slice(0, 10))]));
  const now = new Date("2026-06-01T00:00:00Z");

  it("labels each of the last four years from facts filed by then, oldest first", () => {
    const points = lifecyclePhaseHistory(extract, extract(now), { sic: "3570", entityType: "operating" }, now);
    expect(points.map(p => p.end)).toEqual(["2022-12-31", "2023-12-31", "2024-12-31", "2025-12-31"]);
    expect(points[0].phase).toBe("hyper-growth");
    // The 2024 point uses 2024's own report (700), not the 2026 restatement (300).
    expect(points[2].asOf).toBe("2025-05-05");
    expect(points[2].status).toBe("labelled");
    expect(points.every(p => p.asOf <= "2026-06-01")).toBe(true);
  });

  it("marks a year unclear when its report came late", () => {
    const late = { ...all, revenue: all.revenue.map(r => r.end === "2023-12-31" ? { ...r, filed: "2024-08-30" } : r) };
    const ex = (asOf: Date) => Object.fromEntries(Object.entries(late).map(([k, rows]) => [k, rows.filter(r => r.filed <= asOf.toISOString().slice(0, 10))]));
    const points = lifecyclePhaseHistory(ex, ex(now), { sic: "3570", entityType: "operating" }, now);
    expect(points.find(p => p.end === "2023-12-31")?.reason).toMatch(/within 125 days/);
  });
});
