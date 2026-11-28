import { describe, expect, it, vi } from "vitest";
import { cronAuthorized, dailyReportConfig, runDailyReportCron } from "./daily-report-server";
import type { StudioSnapshot } from "./types";
import type { DailyReport } from "./daily-report";

const now = new Date("2026-11-28T07:00:00.000Z");
const secret = "x".repeat(48);
const env = { RADAR_STUDIO_REPORT_ENABLED: "true", RADAR_STUDIO_REPORT_TOKEN: "c".repeat(64), SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" + "abc123".repeat(5) };
const snapshot: StudioSnapshot = {
  generatedAt: now.toISOString(), market: { benchmark: "SPY", regime: "Unavailable", summary: "", breadth: null, performance: { symbol: "SPY", status: "partial", source: "Alpaca IEX daily bars", asOf: "2026-11-27", retrievedAt: now.toISOString(), adjustmentMethod: "split", reason: null, latestClose: 100, returns: { "1d": 1, "1w": null, "1m": null, "3m": null, "6m": null, "1y": null }, points: [{ date: "2026-11-27", close: 100 }], sma20: null, sma50: null, sma200: null, volatility: null, relativeVolume: null } }, companies: [], news: { status: "unavailable", source: "Alpaca", retrievedAt: null, reason: "unavailable", items: [] }, summary: "", report: { status: "partial", title: "", bullets: [] }, liveExecution: false,
};

describe("report cron", () => {
  it("requires separate restricted store configuration and a strong bearer secret", () => {
    expect(dailyReportConfig(env)).not.toBeNull();
    expect(dailyReportConfig({ ...env, SUPABASE_PUBLISHABLE_KEY: "sb_secret_abc" })).toBeNull();
    expect(dailyReportConfig({ ...env, SUPABASE_URL: "https://fake.example" })).toBeNull();
    expect(dailyReportConfig({ ...env, RADAR_STUDIO_REPORT_ENABLED: "false" })).toBeNull();
    expect(dailyReportConfig({ ...env, RADAR_STUDIO_REPORT_TOKEN: "short" })).toBeNull();
    expect(cronAuthorized("Bearer " + secret, secret)).toBe(true);
    expect(cronAuthorized("Bearer " + secret, undefined)).toBe(false);
    expect(cronAuthorized("Bearer bad", secret)).toBe(false);
    expect(cronAuthorized("Bearer bad", "bad")).toBe(false);
  });
  it("does not consume a data-source request when storage unavailable, duplicate, or weekend", async () => {
    const getSnapshot = vi.fn(async () => snapshot);
    const write = vi.fn();
    const clock = () => now;
    const readFail = vi.fn(async () => ({ status: "unavailable" as const, report: null }));
    expect((await runDailyReportCron({ getSnapshot, write, read: readFail, clock })).status).toBe("unavailable");
    const duplicate = vi.fn(async () => ({ status: "stored" as const, report: { session: "2026-11-27" } as DailyReport }));
    expect((await runDailyReportCron({ getSnapshot, write, read: duplicate, clock })).status).toBe("already-stored");
    expect((await runDailyReportCron({ getSnapshot, write, read: readFail, clock: () => new Date("2026-11-29T07:00Z") })).status).toBe("skipped");
    expect(getSnapshot).not.toHaveBeenCalled(); expect(write).not.toHaveBeenCalled();
  });
  it("uses one snapshot and archives verified partial evidence for a new session", async () => {
    const getSnapshot = vi.fn(async () => snapshot);
    const read = vi.fn(async () => ({ status: "empty" as const, report: null }));
    const write = vi.fn(async () => "inserted" as const);
    const result = await runDailyReportCron({ getSnapshot, write, read, clock: () => now });
    expect(result).toEqual({ status: "archived", session: "2026-11-27", evidence: "partial" });
    expect(getSnapshot).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ status: "partial", session: "2026-11-27" }), snapshot);
  });
});
