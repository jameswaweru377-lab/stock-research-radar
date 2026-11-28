import { describe, expect, it } from "vitest";
import { buildDailyReport, priorNySessionCandidate, reportSessionDecision, validateDailyReport } from "./daily-report";
import type { StudioSnapshot } from "./types";

const now = new Date("2026-11-28T07:00:00.000Z"); // Saturday UTC, Friday NY session
const performance = { symbol: "SPY", status: "ok" as const, source: "Alpaca IEX daily bars", asOf: "2026-11-27", retrievedAt: now.toISOString(), adjustmentMethod: "split" as const, reason: null, latestClose: 100, returns: { "1d": 1.5, "1w": null, "1m": null, "3m": null, "6m": null, "1y": null }, points: [{ date: "2026-11-27", close: 100 }], sma20: null, sma50: null, sma200: null, volatility: null, relativeVolume: null };
const snapshot: StudioSnapshot = { generatedAt: now.toISOString(), market: { benchmark: "SPY", performance, regime: "Sideways market", summary: "private raw text", breadth: null }, companies: [], news: { status: "ok", source: "Alpaca News", retrievedAt: now.toISOString(), reason: null, items: [{ id: "n", headline: "PRIVATE RAW HEADLINE", summary: "PRIVATE BODY", source: "example", url: null, publishedAt: now.toISOString(), symbols: ["SECRET"], category: "leadership", material: true }] }, summary: "private raw summary", report: { title: "private", bullets: ["private raw bullets"], status: "partial" }, liveExecution: false };

describe("daily report safety and session validation", () => {
  it("allows Friday archive on Saturday, but skips prior weekend calendar days", () => {
    expect(priorNySessionCandidate(now)).toBe("2026-11-27");
    expect(priorNySessionCandidate(new Date("2026-11-29T07:00Z"))).toBeNull();
    expect(priorNySessionCandidate(new Date("2026-11-30T07:00Z"))).toBeNull();
    expect(priorNySessionCandidate(new Date("2026-07-07T07:00Z"))).toBe("2026-07-06");
  });
  it("never creates a report for a holiday, unknown, stale or future benchmark observation", () => {
    expect(reportSessionDecision(snapshot, now)).toEqual({ status: "eligible", session: "2026-11-27" });
    for (const asOf of ["2026-11-25", "2026-11-28", null]) {
      expect(reportSessionDecision({ ...snapshot, market: { ...snapshot.market, performance: { ...performance, asOf } } }, now).status).toBe("skipped");
    }
    expect(reportSessionDecision({ ...snapshot, market: { ...snapshot.market, performance: { ...performance, status: "stale" } } }, now).status).toBe("skipped");
  });
  it("keeps only bounded public derived evidence and reports missing data honestly", () => {
    const report = buildDailyReport(snapshot);
    expect(report).toMatchObject({ session: "2026-11-27", status: "partial", market: { return1d: 1.5 }, news: { materialCount: 1 } });
    expect(JSON.stringify(report)).not.toMatch(/PRIVATE|private|SECRET|raw|headline|summary/i);
    expect(validateDailyReport(report)).toEqual(report);
    expect(validateDailyReport({ ...report, privateWatchlist: ["SECRET"] })).toBeNull();
    expect(validateDailyReport({ ...report, market: { ...report.market, return1d: Infinity } })).toBeNull();
  });
  it("does not display historical return or session as current when feed is stale", () => {
    const full = buildDailyReport({ ...snapshot, market: { ...snapshot.market, performance: { ...performance, status: "stale" } } });
    expect(full.status).toBe("partial");
    expect(full.market.status).toBe("stale");
    expect(full.market.return1d).toBeNull();
    expect(full.session).toBeNull();
  });
});
