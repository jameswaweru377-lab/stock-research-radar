import { describe, expect, it } from "vitest";
import { buildResearchDigest } from "./research-digest";
import { researchProfiles } from "./data/seed";
import { approveOrder, createPortfolio, proposeOrder, setKillSwitch, updateMark, writePortfolio } from "./paper-portfolio";
import {
  backgroundPushAvailability, clearReportNotices, deriveRiskNotices, markNoticesRead, notificationStorageKey, nightlyNoticeToInbox,
  readNotificationState, recordReportNotice, isRecentRead, setNotificationPreference, type InboxNotice,
} from "./notification-preferences";

const at = "2026-11-28T12:00:00.000Z";
function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}
function digest(generatedAt = at) {
  const profiles = { status: "demo" as const, data: researchProfiles, source: "Bundled research seed", asOf: null, retrievedAt: null, adjustmentMethod: null };
  return buildResearchDigest({ profiles, issuer: "EXEL", generatedAt });
}
function unwrap<T>(result: { ok: true; value: T } | { ok: false; error: string }) {
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

describe("notification center local opt-in", () => {
  it("defaults every category to off and never logs report notices without consent", () => {
    const storage = memoryStorage();
    expect(readNotificationState(storage).preferences).toEqual({ reports: false, risk: false, nightly: false });
    expect(recordReportNotice(digest(), storage)).toBe(false);
    expect(storage.getItem(notificationStorageKey)).toBeNull();
  });

  it("retains only generic dated report metadata, deduplicates and honors opt-out", () => {
    const storage = memoryStorage();
    expect(setNotificationPreference("reports", true, storage)).toBe(true);
    expect(recordReportNotice(digest(), storage)).toBe(true);
    expect(recordReportNotice(digest(), storage)).toBe(true);
    const saved = readNotificationState(storage);
    expect(saved.reportNotices).toHaveLength(1);
    expect(saved.reportNotices[0]).toEqual({ generatedAt: at, requested: 20, covered: 0, stale: 0, filings: 0, filingRequested: true });
    expect(storage.getItem(notificationStorageKey)).not.toContain("EXEL");
    expect(setNotificationPreference("reports", false, storage)).toBe(true);
    expect(recordReportNotice(digest("2026-11-29T12:00:00.000Z"), storage)).toBe(false);
    expect(readNotificationState(storage).reportNotices).toHaveLength(1);
    expect(clearReportNotices(storage)).toBe(true);
    expect(readNotificationState(storage).reportNotices).toEqual([]);
  });

  it("bounds report history and marks local notices as read", () => {
    const storage = memoryStorage();
    setNotificationPreference("reports", true, storage);
    for (let i = 0; i < 26; i++) {
      recordReportNotice(digest(new Date(Date.parse(at) + i * 1000).toISOString()), storage);
    }
    const saved = readNotificationState(storage);
    expect(saved.reportNotices).toHaveLength(20);
    const latest = saved.reportNotices[0].generatedAt;
    expect(markNoticesRead(["report:" + latest, "unsafe<script>"], storage)).toBe(true);
    expect(readNotificationState(storage).readIds).toEqual(["report:" + latest]);
  });

  it("records the first read time, never extends it, and expires exactly after 24 hours", () => {
    const storage = memoryStorage();
    const id = "report:" + at;
    const read = "2026-11-30T12:00:00.000Z";
    expect(markNoticesRead([id], storage, read)).toBe(true);
    expect(markNoticesRead([id], storage, "2026-12-01T09:00:00.000Z")).toBe(true);
    const state = readNotificationState(storage);
    expect(state.readAt?.[id]).toBe(read);
    expect(isRecentRead(state.readAt?.[id], Date.parse(read) + 86_400_000 - 1)).toBe(true);
    expect(isRecentRead(state.readAt?.[id], Date.parse(read) + 86_400_000)).toBe(false);
    expect(isRecentRead(undefined, Date.parse(read))).toBe(false);
    expect(isRecentRead("invalid", Date.parse(read))).toBe(false);
    expect(clearReportNotices(storage)).toBe(true);
    expect(readNotificationState(storage).readAt?.[id]).toBeUndefined();
  });

  it("rejects duplicate summary IDs in malformed stored history", () => {
    const storage = memoryStorage();
    setNotificationPreference("reports", true, storage);
    recordReportNotice(digest(), storage);
    const saved = JSON.parse(storage.getItem(notificationStorageKey)!);
    saved.reportNotices.push(saved.reportNotices[0]);
    storage.setItem(notificationStorageKey, JSON.stringify(saved));
    expect(readNotificationState(storage).status).toBe("invalid");
  });

  it("fails closed when storage is blocked or corrupt without overwriting malformed state", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(readNotificationState(blocked).status).toBe("unavailable");
    expect(recordReportNotice(digest(), blocked)).toBe(false);
    expect(setNotificationPreference("risk", true, blocked)).toBe(false);
    const storage = memoryStorage();
    storage.setItem(notificationStorageKey, '{"version":99,"preferences":{"risk":true}}');
    expect(readNotificationState(storage).status).toBe("invalid");
    expect(setNotificationPreference("risk", true, storage)).toBe(false);
    expect(storage.getItem(notificationStorageKey)).toContain('"version":99');
  });
});

describe("risk notices grounded only in the replayed hypothetical ledger", () => {
  const ids = (notices: InboxNotice[]) => notices.map(notice => notice.code);
  it("does not invent risk events for empty or ordinary simulation states", () => {
    const storage = memoryStorage();
    expect(deriveRiskNotices(storage)).toMatchObject({ status: "empty", notices: [] });
    writePortfolio(unwrap(createPortfolio(100_000, at)), storage);
    expect(deriveRiskNotices(storage)).toMatchObject({ status: "ready", notices: [] });
  });
  it("reports an enabled kill switch as a simulation-only block", () => {
    const storage = memoryStorage();
    const portfolio = unwrap(createPortfolio(100_000, at));
    writePortfolio(portfolio, storage);
    writePortfolio(unwrap(setKillSwitch(portfolio, true, "2026-11-28T12:01:00.000Z")), storage);
    const result = deriveRiskNotices(storage);
    expect(ids(result.notices)).toEqual(["kill-switch"]);
    expect(result.notices[0]).toMatchObject({ severity: "critical", asOf: "2026-11-28T12:01:00.000Z", kind: "risk" });
    expect(result.notices[0].source).toContain("hypothetical");
  });
  it("reports a latched drawdown only after validated simulated marks cross the threshold", () => {
    const storage = memoryStorage();
    let portfolio = unwrap(createPortfolio(100_000, at));
    for (const [symbol, sector] of [["EXEL", "Healthcare"], ["VNT", "Industrials"]]) {
      const order = { side: "buy" as const, symbol, sector, quantity: 10, priceCents: 1000, feeCents: 0 };
      portfolio = unwrap(approveOrder(portfolio, unwrap(proposeOrder(portfolio, order)), "2026-11-28T12:01:00.000Z"));
    }
    for (const symbol of ["EXEL", "VNT"]) portfolio = unwrap(updateMark(portfolio, symbol, 100, "2026-11-28T12:02:00.000Z"));
    expect(portfolio.drawdownLatched).toBe(true);
    expect(writePortfolio(portfolio, storage)).toBe(true);
    const result = deriveRiskNotices(storage);
    const drawdown = result.notices.find(notice => notice.code === "drawdown-latch");
    expect(drawdown?.severity).toBe("critical");
    expect(drawdown?.detail).toContain("18.00%");
    expect(drawdown?.detail).toContain("not a guaranteed maximum loss");
  });
  it("reports current concentration breaches caused by hypothetical mark changes", () => {
    const storage = memoryStorage();
    const portfolio = unwrap(createPortfolio(100_000, at));
    const order = { side: "buy" as const, symbol: "EXEL", sector: "Healthcare", quantity: 10, priceCents: 1000, feeCents: 0 };
    const filled = unwrap(approveOrder(portfolio, unwrap(proposeOrder(portfolio, order)), "2026-11-28T12:01:00.000Z"));
    const marked = unwrap(updateMark(filled, "EXEL", 4000, "2026-11-28T12:02:00.000Z"));
    writePortfolio(marked, storage);
    const result = deriveRiskNotices(storage);
    expect(ids(result.notices)).toContain("position-concentration");
    expect(ids(result.notices)).toContain("sector-concentration");
    expect(result.notices.every(notice => notice.href === "/portfolio")).toBe(true);
  });
});

describe("background push fails closed", () => {
  it("never enables a subscription without server identity and authenticated opt-in", () => {
    expect(backgroundPushAvailability()).toMatchObject({ enabled: false });
  });
});

describe("manual nightly review notices", () => {
  const summary = { state: "partial", session: "2026-11-27", reviewed_at: "2026-11-27T20:00:00Z", report_id: "a".repeat(64) };
  it("labels incomplete manually imported evidence without claiming an automated or verified review", () => {
    const notice = nightlyNoticeToInbox(summary);
    expect(notice).toMatchObject({ kind: "nightly", severity: "attention", asOf: summary.reviewed_at, href: "/nightly", id: "nightly:" + summary.report_id });
    expect(notice?.detail).toContain("not independently verified");
    expect(notice?.detail).toContain("2026-11-27");
  });
  it("retains the microsecond precision emitted by the offline review CLI", () => {
    const reviewed_at = "2026-11-27T20:00:00.123456Z";
    expect(nightlyNoticeToInbox({ ...summary, reviewed_at })?.asOf).toBe(reviewed_at);
  });
  it("rejects invalid or malicious summary data", () => {
    expect(nightlyNoticeToInbox({ ...summary, report_id: "<script>" })).toBeNull();
    expect(nightlyNoticeToInbox({ ...summary, state: "live" })).toBeNull();
    expect(nightlyNoticeToInbox({ ...summary, session: "2026-11-31" })).toBeNull();
  });
});
