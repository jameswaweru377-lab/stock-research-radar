"use client";
// The device's own notices (reports, paper risk, nightly review), shared by the notification center and the bell badge.
import { useSyncExternalStore } from "react";
import {
  deriveRiskNotices, emptyNotificationState, nightlyNoticeToInbox, notificationChangeEvent, notificationStorageKey,
  readNotificationState, reportNoticeToInbox, studioReportNoticeToInbox, type InboxNotice, type NotificationState,
} from "@/lib/notification-preferences";
import { portfolioStorageKey } from "@/lib/paper-portfolio";
import { nightlyReportEvent, nightlyReportStorageKey, readNightlyReport } from "@/lib/nightly-report";

export type RiskStatus = ReturnType<typeof deriveRiskNotices>["status"] | "off";
export type NightlyStatus = "off" | "empty" | "ready" | "unavailable" | "invalid";
export type Snapshot = { state: NotificationState; riskStatus: RiskStatus; nightlyStatus: NightlyStatus; notices: InboxNotice[] };
export const serverSnapshot = JSON.stringify({ state: emptyNotificationState(), riskStatus: "off", nightlyStatus: "off", notices: [] } satisfies Snapshot);

export function getSnapshot() {
  const state = readNotificationState();
  const risk = state.preferences.risk ? deriveRiskNotices() : null;
  const nightly = state.preferences.nightly ? readNightlyReport() : null;
  const nightlyNotice = nightly?.status === "ready" ? nightlyNoticeToInbox(nightly.report) : null;
  const notices = [
    ...state.reportNotices.map(reportNoticeToInbox),
    ...state.studioNotices.map(studioReportNoticeToInbox),
    ...(risk?.notices ?? []),
    ...(nightlyNotice ? [nightlyNotice] : []),
  ].sort((a, b) => {
    const rank = { critical: 2, attention: 1, info: 0 };
    return rank[b.severity] - rank[a.severity] || Date.parse(b.asOf) - Date.parse(a.asOf) || a.id.localeCompare(b.id);
  });
  return JSON.stringify({ state, riskStatus: risk?.status ?? "off", nightlyStatus: nightly?.status === "ready" && !nightlyNotice ? "invalid" : nightly?.status ?? "off", notices } satisfies Snapshot);
}

export function subscribe(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === notificationStorageKey || event.key === portfolioStorageKey || event.key === nightlyReportStorageKey || event.key === null) listener();
  }
  window.addEventListener(notificationChangeEvent, listener);
  window.addEventListener("radar:paper-portfolio", listener);
  window.addEventListener(nightlyReportEvent, listener);
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", listener);
  return () => {
    window.removeEventListener(notificationChangeEvent, listener);
    window.removeEventListener("radar:paper-portfolio", listener);
    window.removeEventListener(nightlyReportEvent, listener);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", listener);
  };
}

/** How many of this device's notices are unread. */
export function useLocalUnreadCount(): number {
  const raw = useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot);
  const { state, notices }: Snapshot = JSON.parse(raw);
  return notices.filter(notice => !state.readIds.includes(notice.id)).length;
}
