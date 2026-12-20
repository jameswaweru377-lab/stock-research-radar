import { describe, expect, it } from "vitest";
import { lifecycleShadowScore, SHADOW_WEIGHTS } from "./lifecycle-shadow";
import type { CompanyResearch } from "./types";
import type { LifecycleResult } from "../sec/lifecycle-phase";

const lifecycle = (phase: LifecycleResult["phase"], metrics: Partial<LifecycleResult["metrics"]> = {}): LifecycleResult => ({
  version: "lifecycle-v1", status: phase ? "labelled" : "unclear", phase, confidence: phase ? "high" : null, reason: "", flags: [], fiscalYearEnds: [], previous: null, movement: null,
  metrics: { growth: null, growthYears: null, growth1y: null, marginMedian: null, marginLatest: null, marginTrend: null, cashReturn: null, fcfPositiveYears: null, revenue: null, cashReturnedLatest: null, ...metrics },
});
const company = (l: LifecycleResult | undefined, extra: Partial<CompanyResearch["fundamentals"]> = {}): CompanyResearch => ({
  symbol: "TEST", name: "Test", sector: "", industry: "", status: "researched", score: 60, reasons: [], cautions: [],
  performance: {} as CompanyResearch["performance"],
  fundamentals: { lifecycle: l, freeCashFlow: null, debtToAssets: null, ...extra } as CompanyResearch["fundamentals"],
  methodology: { version: "durable-v2.2", components: { financialHealth: 60, growth: 60, valuation: 60, trend: 60, risk: 60 }, forwardEvidence: "unassessed", catalysts: [], confidence: "limited" },
} as CompanyResearch);

describe("lifecycle shadow score", () => {
  it("keeps every phase's weights summing to one", () => {
    for (const w of Object.values(SHADOW_WEIGHTS)) expect(w.health + w.growth + w.valuation + w.trend + w.risk).toBeCloseTo(1, 10);
  });
  it("matches the live formula when the phase is unclear", () => {
    expect(lifecycleShadowScore(company(lifecycle(null))).shadowScore).toBe(60);
    expect(lifecycleShadowScore(company(undefined)).shadowScore).toBe(60);
  });
  it("gives a startup no score and skips companies the live model did not score", () => {
    expect(lifecycleShadowScore(company(lifecycle("startup"))).shadowScore).toBeNull();
    expect(lifecycleShadowScore({ ...company(lifecycle(null)), status: "insufficient", score: null }).shadowScore).toBeNull();
  });
  it("uses free-cash-flow yield for a declining company", () => {
    const r = lifecycleShadowScore(company(lifecycle("decline"), { freeCashFlow: 10, marketCapEstimate: 100, debtToAssets: 10 }));
    expect(r.components?.valuation).toBe(100);
    expect(r.components?.health).toBe(Math.round(.7 * 60 + .3 * 80));
  });
  it("adds shareholder yield for capital return and margin trend for operating leverage", () => {
    expect(lifecycleShadowScore(company(lifecycle("capital-return", { cashReturnedLatest: 2 }), { marketCapEstimate: 100 })).components?.valuation).toBe(Math.round((60 + 30) / 2));
    expect(lifecycleShadowScore(company(lifecycle("operating-leverage", { marginTrend: 4 }))).components?.health).toBe(Math.round(.75 * 60 + .25 * 70));
  });
});
