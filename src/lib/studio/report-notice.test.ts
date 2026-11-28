import { describe, expect, it } from "vitest";
import { clearReportNotices, readNotificationState, recordStudioReportNotice, setNotificationPreference, studioReportNoticeToInbox } from "../notification-preferences";
import type { DailyReport } from "./daily-report";

function storage() { const values = new Map<string, string>(); return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } }; }
const report: DailyReport = { version: 1, session: "2026-11-27", generatedAt: "2026-11-28T07:00:00.000Z", status: "partial", market: { benchmark: "SPY", status: "partial", asOf: "2026-11-27", retrievedAt: "2026-11-28T06:59:00.000Z", regime: "Unavailable", return1d: null }, coverage: { requested: 13, researched: 1, underReview: 3, insufficient: 9 }, news: { status: "unavailable", materialCount: null, retrievedAt: null } };

describe("daily reports local notice consent", () => {
  it("requires consent, stores metadata only, deduplicates by session, prefers the saved archive and clears notices", () => {
    const disk = storage();
    expect(recordStudioReportNotice(report, false, disk)).toBe(false);
    setNotificationPreference("reports", true, disk);
    expect(recordStudioReportNotice(report, false, disk)).toBe(true);
    expect(recordStudioReportNotice(report, true, disk)).toBe(true);
    expect(recordStudioReportNotice(report, false, disk)).toBe(true);
    const notices = readNotificationState(disk).studioNotices;
    expect(notices).toEqual([{ session: "2026-11-27", generatedAt: report.generatedAt, status: "partial", archived: true }]);
    expect(studioReportNoticeToInbox(notices[0])).toMatchObject({ kind: "report", severity: "attention", href: "/reports" });
    setNotificationPreference("reports", false, disk);
    expect(recordStudioReportNotice(report, true, disk)).toBe(false);
    clearReportNotices(disk);
    expect(readNotificationState(disk).studioNotices).toEqual([]);
  });
});
