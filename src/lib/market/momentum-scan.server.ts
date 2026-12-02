/** Deterministic batch orchestration. Provider acquisition and scheduling are separate adapters. */
import { assessMomentum, type MomentumAssessment, type MomentumInput, type MomentumRisk } from "./momentum-engine";
import { buildMomentumInput } from "./momentum-input";
import type { HistoricalMomentumSession } from "./momentum-baseline";
import type { MomentumBaseline } from "./momentum-baseline";
import { recordMomentumAssessments, type MomentumStoreWrite } from "./momentum-store.server";

export type MomentumCandidateObservation = {
  symbol: string;
  sessionStartTimestamp: string;
  sessionBars: HistoricalMomentumSession["bars"];
  barIntervalMinutes?: 1 | 5;
  sessionCumulativeVolume?: number;
  sessionCumulativeTypicalDollarVolume?: number;
  baseline: MomentumBaseline;
  spreadBps: number | null;
  floatShares?: number | null;
  riskEvidence?: Partial<Record<Exclude<MomentumRisk, "low-price" | "low-dollar-volume" | "liquidity-estimate-incomplete" | "wide-spread" | "spread-unavailable" | "high-volatility" | "low-float">, boolean>>;
  maxBarAgeSeconds?: number;
};
export type MomentumBatchResult = {
  status: "completed" | "partial" | "unavailable";
  candidates: number;
  assessed: number;
  skipped: number;
  detected: number;
  stored: number;
  newEvents: MomentumStoreWrite["newEvents"];
  storageFailedBatches: number;
};
type Dependencies = {
  clock?: () => Date;
  store?: (assessments: MomentumAssessment[]) => Promise<MomentumStoreWrite>;
};
const empty = (candidates = 0): MomentumBatchResult => ({
  status: "unavailable", candidates, assessed: 0, skipped: candidates, detected: 0,
  stored: 0, newEvents: [], storageFailedBatches: 0,
});

/** Builds scores from validated observations and writes idempotent signal batches of at most 100. */
export async function runMomentumAssessmentBatch(
  observations: MomentumCandidateObservation[],
  deps: Dependencies = {},
): Promise<MomentumBatchResult> {
  if (!Array.isArray(observations) || observations.length > 5_000) return empty(Array.isArray(observations) ? observations.length : 0);
  const symbols = observations.map(item => typeof item?.symbol === "string" ? item.symbol.trim().toUpperCase() : "");
  if (symbols.some(symbol => !/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) || new Set(symbols).size !== symbols.length) return empty(observations.length);

  const now = deps.clock?.() ?? new Date();
  if (!Number.isFinite(now.valueOf())) return empty(observations.length);
  const assessments: MomentumAssessment[] = [];
  let assessed = 0;
  let skipped = 0;
  for (const observation of observations) {
    const built = buildMomentumInput({
      symbol: observation.symbol,
      sessionStartTimestamp: observation.sessionStartTimestamp,
      sessionBars: observation.sessionBars,
      barIntervalMinutes: observation.barIntervalMinutes,
      sessionCumulativeVolume: observation.sessionCumulativeVolume,
      sessionCumulativeTypicalDollarVolume: observation.sessionCumulativeTypicalDollarVolume,
      baseline: observation.baseline,
      now,
      maxBarAgeSeconds: observation.maxBarAgeSeconds,
      spreadBps: observation.spreadBps,
      floatShares: observation.floatShares,
      riskEvidence: observation.riskEvidence,
    });
    if (built.status !== "ok") {
      skipped++;
      continue;
    }
    const result = assessMomentum(built.input as MomentumInput);
    assessed++;
    if (result.eligible && result.stage !== "insufficient-data") assessments.push(result);
  }

  if (!assessments.length) return {
    status: "completed", candidates: observations.length, assessed, skipped,
    detected: 0, stored: 0, newEvents: [], storageFailedBatches: 0,
  };

  const store = deps.store ?? recordMomentumAssessments;
  let stored = 0;
  let storageFailedBatches = 0;
  const newEvents: MomentumStoreWrite["newEvents"] = [];
  for (let i = 0; i < assessments.length; i += 100) {
    let result: MomentumStoreWrite;
    try {
      result = await store(assessments.slice(i, i + 100));
    } catch {
      storageFailedBatches++;
      continue;
    }
    if (result.status !== "stored") {
      storageFailedBatches++;
      continue;
    }
    stored += result.savedCount;
    newEvents.push(...result.newEvents);
  }
  return {
    status: storageFailedBatches ? "partial" : "completed",
    candidates: observations.length,
    assessed,
    skipped,
    detected: assessments.length,
    stored,
    newEvents,
    storageFailedBatches,
  };
}
