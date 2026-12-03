import { describe, expect, it, vi } from "vitest";
import { runMomentumAssessmentBatch, type MomentumCandidateObservation } from "./momentum-scan.server";
import type { MomentumBar } from "./momentum-engine";
import type { MomentumBaseline } from "./momentum-baseline";

const start = new Date(Date.UTC(2026, 10, 30, 14, 30));
const baseline: MomentumBaseline = {
  status: "ok", reason: null, sameTimeOfDayMedianVolume: 20_000,
  averageDailyDollarVolume: 2_000_000, volumeSampleSessions: 5,
  dollarVolumeSampleSessions: 20, liquidityCoverage: "single-venue",
};
function makeObservation(symbol: string): MomentumCandidateObservation {
  let close = 10;
  const sessionBars: MomentumBar[] = Array.from({ length: 61 }, (_, minute) => {
    const open = close;
    close *= 1.002;
    return {
      timestamp: new Date(start.valueOf() + minute * 60_000).toISOString(),
      open, high: close * 1.001, low: open * 0.999, close, volume: 1_000,
    };
  });
  return { symbol, sessionStartTimestamp: start.toISOString(), sessionBars, baseline, spreadBps: null };
}
const now = new Date(start.valueOf() + 60 * 60_000 + 30_000);
const stored = async (assessments: { symbol: string }[]) => ({
  status: "stored" as const, savedCount: assessments.length, newEvents: [],
});

describe("momentum assessment batch orchestration", () => {
  it("scores validated candidates and persists only detected signal stages", async () => {
    const store = vi.fn(stored);
    const result = await runMomentumAssessmentBatch([makeObservation("TEST")], { store, clock: () => now });
    expect(result.status).toBe("completed");
    expect(result.candidates).toBe(1);
    expect(result.assessed).toBe(1);
    expect(result.detected).toBe(1);
    expect(result.stored).toBe(1);
    expect(store).toHaveBeenCalledOnce();
  });

  it("records fresh closed setup evidence separately and keeps stage storage working if research fails", async () => {
    const observation=makeObservation("TEST");
    const prior=observation.sessionBars[58].close;
    observation.sessionBars[59]={...observation.sessionBars[59],open:prior,high:prior*1.05,low:prior*.999,close:prior*1.045,volume:3000};
    const store=vi.fn(stored),recordResearch=vi.fn().mockRejectedValue(new Error("temporary research failure"));
    const result=await runMomentumAssessmentBatch([observation],{store,recordResearch,clock:()=>now});
    expect(recordResearch).toHaveBeenCalledOnce();
    expect(recordResearch.mock.calls[0][0][0].evidence).toContainEqual(expect.objectContaining({rule:"volume-breakout",direction:"bullish"}));
    expect(result.status).toBe("completed");
    expect(result.stored).toBe(1);
  });

  it("skips stale candidates and does not call storage for an empty batch", async () => {
    const observation = makeObservation("STALE");
    const store = vi.fn(stored);
    const result = await runMomentumAssessmentBatch([observation], {
      store, clock: () => new Date(now.valueOf() + 10 * 60_000),
    });
    expect(result.status).toBe("completed");
    expect(result.skipped).toBe(1);
    expect(result.detected).toBe(0);
    expect(store).not.toHaveBeenCalled();
  });

  it("rejects duplicate symbols before writing", async () => {
    const store = vi.fn(stored);
    const result = await runMomentumAssessmentBatch([makeObservation("TEST"), makeObservation("test")], { store, clock: () => now });
    expect(result.status).toBe("unavailable");
    expect(store).not.toHaveBeenCalled();
  });

  it("splits persisted signal batches at the 100-record RPC limit", async () => {
    const observations = Array.from({ length: 101 }, (_, index) => makeObservation("T" + String(index).padStart(3, "0")));
    const store = vi.fn(stored);
    const result = await runMomentumAssessmentBatch(observations, { store, clock: () => now });
    expect(result.detected).toBe(101);
    expect(result.stored).toBe(101);
    expect(store).toHaveBeenCalledTimes(2);
    expect(store.mock.calls.map(call => call[0].length)).toEqual([100, 1]);
  });

  it("reports partial storage failure instead of claiming a complete scan", async () => {
    const store = vi.fn()
      .mockResolvedValueOnce({ status: "stored" as const, savedCount: 1, newEvents: [] })
      .mockResolvedValueOnce({ status: "unavailable" as const, savedCount: 0, newEvents: [] });
    const observations = Array.from({ length: 101 }, (_, index) => makeObservation("T" + String(index).padStart(3, "0")));
    const result = await runMomentumAssessmentBatch(observations, { store, clock: () => now });
    expect(result.status).toBe("partial");
    expect(result.stored).toBe(1);
    expect(result.storageFailedBatches).toBe(1);
  });
});
