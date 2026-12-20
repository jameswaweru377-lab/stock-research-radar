/** Phase-aware shadow score, lifecycle-v1-shadow (docs/LIFECYCLE_PHASE_SPEC.md, "Shadow score").
 * It is stored next to the live Durable score for the pre-registered forward test
 * (docs/LIFECYCLE_PHASE_SCORE_PREREGISTRATION.md) and is never shown as the research priority. */
import type { LifecyclePhase, LifecycleStatus } from "../sec/lifecycle-phase";
import type { CompanyResearch } from "./types";

export const SHADOW_VERSION = "lifecycle-v1-shadow" as const;
type Weights = { health: number; growth: number; valuation: number; trend: number; risk: number };
/** Trend 10% and volatility 15% stay as in Durable v2.1/v2.2 for every phase. */
export const SHADOW_WEIGHTS: Record<Exclude<LifecyclePhase, "startup"> | "default", Weights> = {
  "hyper-growth": { health: .20, growth: .35, valuation: .20, trend: .10, risk: .15 },
  "operating-leverage": { health: .25, growth: .25, valuation: .25, trend: .10, risk: .15 },
  "capital-return": { health: .35, growth: .15, valuation: .25, trend: .10, risk: .15 },
  decline: { health: .35, growth: .10, valuation: .30, trend: .10, risk: .15 },
  default: { health: .30, growth: .25, valuation: .20, trend: .10, risk: .15 },
};
export type ShadowScore = {
  symbol: string; status: LifecycleStatus | "unavailable"; phase: LifecyclePhase | null; confidence: "high" | "low" | null;
  liveScore: number | null; shadowScore: number | null;
  components: { health: number; growth: number; valuation: number; trend: number; risk: number } | null;
};
const clamp = (v: number) => Math.max(0, Math.min(100, v));
const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
/** Three-step buckets in the same style as the live P/E valuation (100 / 65 / 30). */
const bucket = (v: number, high: number, mid: number, higherIsBetter: boolean) =>
  higherIsBetter ? (v >= high ? 100 : v >= mid ? 65 : 30) : (v <= high ? 100 : v <= mid ? 65 : 30);

export function lifecycleShadowScore(company: CompanyResearch): ShadowScore {
  const f = company.fundamentals, l = f.lifecycle, live = company.methodology?.components;
  const base: ShadowScore = { symbol: company.symbol, status: l?.status ?? "unavailable", phase: l?.phase ?? null, confidence: l?.confidence ?? null, liveScore: company.score, shadowScore: null, components: null };
  // Only companies the live model scored are compared, so both scores rest on the same evidence.
  if (company.status !== "researched" || company.score === null || !live) return base;
  if (l?.phase === "startup") return base; // spec: no overall score for a startup
  let health = live.financialHealth, valuation = live.valuation;
  const growth = live.growth, trend = live.trend, risk = live.risk;
  const cap = f.marketCapEstimate;
  switch (l?.phase) {
    case "hyper-growth": {
      const ps = f.biotechValuation?.marketCapToAnnualRevenue;
      if (finite(ps) && ps > 0) valuation = bucket(ps, 3, 8, false);
      const runway = f.biotechValuation?.cashRunwayMonths;
      if (finite(runway)) health = Math.round(.5 * health + .5 * clamp(runway / 36 * 100));
      break;
    }
    case "operating-leverage": {
      const trendPoints = l.metrics.marginTrend;
      if (finite(trendPoints)) health = Math.round(.75 * health + .25 * clamp(50 + trendPoints * 5));
      break;
    }
    case "capital-return": {
      const returned = l.metrics.cashReturnedLatest;
      if (finite(returned) && finite(cap) && cap > 0) valuation = Math.round((valuation + bucket(returned / cap * 100, 6, 3, true)) / 2);
      break;
    }
    case "decline": {
      if (finite(f.freeCashFlow) && finite(cap) && cap > 0) valuation = bucket(f.freeCashFlow / cap * 100, 8, 4, true);
      if (finite(f.debtToAssets)) health = Math.round(.7 * health + .3 * clamp(100 - 2 * f.debtToAssets));
      break;
    }
  }
  const w = l?.phase ? SHADOW_WEIGHTS[l.phase as Exclude<LifecyclePhase, "startup">] : SHADOW_WEIGHTS.default;
  const components = { health, growth, valuation, trend, risk };
  const score = Math.round(w.health * health + w.growth * growth + w.valuation * valuation + w.trend * trend + w.risk * risk);
  return { ...base, shadowScore: Number.isFinite(score) ? score : null, components };
}

export type ShadowArchive = { version: typeof SHADOW_VERSION; session: string; generatedAt: string; rows: ShadowScore[] };
export function captureShadowArchive(companies: readonly CompanyResearch[], session: string, generatedAt: string): ShadowArchive {
  return { version: SHADOW_VERSION, session, generatedAt, rows: companies.map(lifecycleShadowScore) };
}
