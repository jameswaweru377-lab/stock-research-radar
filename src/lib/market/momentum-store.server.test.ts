import { describe, expect, it, vi } from "vitest";
import {
  readMomentumSignals, recordMomentumAssessments, validateMomentumStoreRead,
  type StoredMomentumSignal,
} from "./momentum-store.server";
import type { MomentumAssessment } from "./momentum-engine";

const config = {
  url: "https://dsswwnetoronbornucdd.supabase.co",
  publishableKey: "sb_publishable_test_key_12345678901234567890",
  token: "a".repeat(64),
};
const timestamp = "2026-11-30T15:00:00.000Z";
const signal: StoredMomentumSignal = {
  symbol: "TEST",
  stage: "early-momentum",
  score: 72.4,
  asOf: timestamp,
  features: { return5m: 0.02, relativeVolume: 3.2 },
  riskFlags: [],
  firstSeenAt: timestamp,
  lastSeenAt: timestamp,
  lastAlertedStage: "early-momentum",
  lastAlertedAt: timestamp,
};
const readPayload = { status: "ready", sessionDate: "2026-11-30", signals: [signal], events: [] };

describe("Momentum signal storage bridge", () => {
  it("validates the bounded persisted signal response", () => {
    expect(validateMomentumStoreRead(readPayload, new Date("2026-11-30T16:00:00.000Z"))).toMatchObject({
      status: "ready", sessionDate: "2026-11-30", signals: [{ symbol: "TEST", stage: "early-momentum" }],
    });
  });

  it("accepts PostgreSQL UTC-offset timestamps as well as Alpaca Z timestamps", () => {
    const offset = "2026-11-30T15:00:00+00:00";
    const payload = {
      ...readPayload,
      signals: [{ ...signal, asOf: offset, firstSeenAt: offset, lastSeenAt: offset, lastAlertedAt: offset }],
    };
    expect(validateMomentumStoreRead(payload, new Date("2026-11-30T16:00:00.000Z"))?.status).toBe("ready");
  });

  it("rejects malformed or duplicate signal rows", () => {
    expect(validateMomentumStoreRead({ ...readPayload, signals: [{ ...signal, score: 101 }] })).toBeNull();
    expect(validateMomentumStoreRead({ ...readPayload, signals: [signal, signal] })).toBeNull();
    expect(validateMomentumStoreRead({ ...readPayload, sessionDate: null })).toBeNull();
  });

  it("reads only through the restricted RPC and never returns the bearer token", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body).toEqual({ p_token: config.token });
      return new Response(JSON.stringify(readPayload), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const result = await readMomentumSignals({ config, fetcher, clock: () => new Date("2026-11-30T16:00:00.000Z") });
    expect(result.status).toBe("ready");
    expect(fetcher).toHaveBeenCalledOnce();
    expect(String(fetcher.mock.calls[0][0])).toContain("/rest/v1/rpc/radar_momentum_read");
  });

  it("accepts the full bounded 100-signal response without truncating persisted history", async () => {
    const signals = Array.from({ length: 100 }, (_, index) => ({
      ...signal,
      symbol: "T" + String(index).padStart(3, "0"),
      features: { evidence: "x".repeat(3000) },
    }));
    const payload = { ...readPayload, signals };
    const fetcher = vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 }));
    const result = await readMomentumSignals({ config, fetcher, clock: () => new Date("2026-11-30T16:00:00.000Z") });
    expect(result.status).toBe("ready");
    expect(result.signals).toHaveLength(100);
  });

  it("returns unavailable rather than trusting malformed database output", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ ...readPayload, signals: "not-an-array" }), { status: 200 }));
    const result = await readMomentumSignals({ config, fetcher });
    expect(result.status).toBe("unavailable");
    expect(result.signals).toEqual([]);
  });

  it("records only eligible, fully calculated signal stages", async () => {
    const assessment = {
      symbol: "TEST", stage: "early-momentum", score: 72.44, eligible: true,
      features: { return5m: 0.02, relativeVolume: 3.2 }, riskFlags: [], asOf: "2026-11-30T15:00:00Z",
    } as unknown as MomentumAssessment;
    const insufficient = {
      symbol: "MISS", stage: "insufficient-data", score: null, eligible: false,
      features: null, riskFlags: ["stale-data"], asOf: timestamp,
    } as unknown as MomentumAssessment;
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.p_token).toBe(config.token);
      expect(body.p_signals).toHaveLength(1);
      expect(body.p_signals[0]).toMatchObject({ symbol: "TEST", stage: "early-momentum", score: 72.4, asOf: timestamp });
      return new Response(JSON.stringify({ status: "stored", savedCount: 1, newEvents: [] }), { status: 200 });
    });
    const result = await recordMomentumAssessments([assessment, insufficient], { config, fetcher });
    expect(result).toEqual({ status: "stored", savedCount: 1, newEvents: [] });
    expect(String(fetcher.mock.calls[0][0])).toContain("/rest/v1/rpc/radar_momentum_record");
  });

  it("does not call storage for an empty eligible batch", async () => {
    const fetcher = vi.fn();
    const result = await recordMomentumAssessments([], { config, fetcher });
    expect(result).toEqual({ status: "stored", savedCount: 0, newEvents: [] });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
