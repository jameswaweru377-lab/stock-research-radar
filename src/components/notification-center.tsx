"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import {
  clearReportNotices, deriveRiskNotices, emptyNotificationState,
  markNoticesRead, nightlyNoticeToInbox, notificationChangeEvent, notificationStorageKey, readNotificationState,
  reportNoticeToInbox, studioReportNoticeToInbox, setNotificationPreference, type InboxNotice, type NotificationCategory, type NotificationState,
} from "@/lib/notification-preferences";
import { portfolioStorageKey } from "@/lib/paper-portfolio";
import { nightlyReportEvent, nightlyReportStorageKey, readNightlyReport } from "@/lib/nightly-report";
import { WebPushControls } from "./web-push-controls";
import { ResearchAlerts } from "./research-alerts";
import { PwaControls } from "./pwa-controls";
import styles from "./notification-center.module.css";

type RiskStatus = ReturnType<typeof deriveRiskNotices>["status"] | "off";
type NightlyStatus = "off" | "empty" | "ready" | "unavailable" | "invalid";
type Snapshot = { state: NotificationState; riskStatus: RiskStatus; nightlyStatus: NightlyStatus; notices: InboxNotice[] };
const serverSnapshot = JSON.stringify({ state: emptyNotificationState(), riskStatus: "off", nightlyStatus: "off", notices: [] } satisfies Snapshot);
const UTC = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

const preferences = [
  { category: "reports", title: "Research reports", text: "Record a dated, generic summary when you view a session report or generate a research digest. No tickers or price values are saved." },
  { category: "risk", title: "Paper risk controls", text: "Show active local simulation kill switch, drawdown latch and concentration notices when you open or refresh this center." },
  { category: "nightly", title: "Nightly reviews", text: "Show status from a manually imported review artifact. Does not schedule or run a report." },
] satisfies { category: NotificationCategory; title: string; text: string }[];

function getSnapshot() {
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

function subscribe(listener: () => void) {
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

function NoticeIcon({ kind }: { kind: InboxNotice["kind"] }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === "risk" ? <><path d="M12 3.5 21 7v5c0 4.5-3.2 7.2-9 9-5.8-1.8-9-4.5-9-9V7l9-3.5Z"/><path d="M12 8v5m0 3h.01"/></> :
      kind === "nightly" ? <><path d="M20 15.5a8.8 8.8 0 0 1-11.2-11.6A9 9 0 1 0 20 15.5Z"/><path d="M17 3v5m-2.5-2.5h5"/></> :
        <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h4"/></>}
  </svg>;
}

export function NotificationCenter() {
  const { state, riskStatus, nightlyStatus, notices }: Snapshot = JSON.parse(useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot));
  const [filter, setFilter] = useState<"all" | InboxNotice["kind"]>("all");
  const [message, setMessage] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const editable = state.status === "ready";
  const unread = notices.filter(notice => !state.readIds.includes(notice.id));
  const visible = filter === "all" ? notices : notices.filter(notice => notice.kind === filter);
  const riskCount = notices.filter(notice => notice.kind === "risk").length;

  function toggle(category: NotificationCategory, enabled: boolean) {
    setMessage(setNotificationPreference(category, enabled) ? "Local notification preference saved." : "Preference could not be saved. No new notification collection was enabled.");
  }
  function markRead(ids: string[]) {
    setMessage(markNoticesRead(ids) ? "Notices marked as read." : "Read status could not be saved.");
  }
  function refresh() {
    window.dispatchEvent(new Event(notificationChangeEvent));
    setMessage("Local notification sources checked. No remote feed was requested.");
  }

  return (
    <div className={styles.page}>
      <header className="radar-page-heading">
        <div>
          <p className="eyebrow">Research workspace / On device</p>
          <h1 className="mt-2">Notification center</h1>
          <p className="muted mt-2">Review research evidence changes, report notices and local paper-risk conditions. No continuous monitoring, buy alerts or personalized trade messages. Local notices and optional background delivery are separate.</p>
        </div>
        <button type="button" className="control" onClick={refresh}>Refresh local notices <span aria-hidden="true">↻</span></button>
      </header>

      <section className={styles.stats} aria-label="Notification coverage">
        <div className={styles.stat + " panel"}>
          <p className="muted">Unread local notices</p>
          <strong>{unread.length}</strong>
          <span className="badge">On device</span>
        </div>
        <div className={styles.stat + " panel"}>
          <p className="muted">Local risk conditions</p>
          <strong>{state.preferences.risk && riskStatus === "ready" ? riskCount : "—"}</strong>
          <span className="muted text-xs">{riskStatus === "off" ? "Off" : riskStatus === "empty" ? "No ledger" : riskStatus === "ready" ? "Hypothetical simulation" : "Ledger unavailable"}</span>
        </div>
        <div className={styles.stat + " panel"}>
          <p className="muted">Background push</p>
          <strong className={styles.statusValue}>Optional</strong>
          <Link className={styles.noticeLink} href="#background-digest">Check device readiness below</Link>
        </div>
      </section>

      {!editable && (
        <p className={styles.notice + " panel"} role="status">{state.status === "invalid" ? "Stored notification preferences failed validation. They were not overwritten. Collection is disabled." : "Browser storage is unavailable. Local preferences and notice history cannot be saved."}</p>
      )}
      {message && <p className={styles.message} role="status">{message}</p>}

      <div className={styles.workspace}>
        <section className={styles.inbox + " panel"} aria-labelledby="notice-heading">
          <div className={styles.sectionHeading}>
            <div><p className="eyebrow">Evidence inbox</p><h2 id="notice-heading">Research notices</h2></div>
            <button type="button" className="control" onClick={() => markRead(unread.map(notice => notice.id))} disabled={!editable || unread.length === 0}>Mark all read</button>
          </div>
          <div className={styles.filters} role="group" aria-label="Filter notices">
            {([["all", "All"], ["report", "Reports"], ["risk", "Paper risk"], ["nightly", "Nightly"]] as const).map(([kind, label]) => (
              <button type="button" key={kind} aria-pressed={filter === kind} onClick={() => setFilter(kind)} className={styles.filter}>{label}</button>
            ))}
          </div>
          {visible.length ? (
            <ul className={styles.notices}>
              {visible.map(notice => {
                const read = state.readIds.includes(notice.id);
                return <li key={notice.id} data-read={read} data-severity={notice.severity}>
                  <div className={styles.noticeIcon}><NoticeIcon kind={notice.kind} /></div>
                  <div className={styles.noticeBody}>
                    <div className={styles.noticeMeta}>
                      <span className="badge" data-status={notice.severity === "critical" ? "error" : notice.severity === "attention" ? "stale" : "ok"}>{notice.severity === "critical" ? "Risk control" : notice.severity === "attention" ? "Review" : "Information"}</span>
                      {!read && <span className={styles.unread}>Unread</span>}
                    </div>
                    <h3>{notice.title}</h3>
                    <p>{notice.detail}</p>
                    <div className={styles.provenance}>
                      <span>{notice.source}</span>
                      <time dateTime={notice.asOf}>{UTC.format(new Date(notice.asOf))} UTC</time>
                    </div>
                    <Link href={notice.href} className={styles.noticeLink}>Open {notice.kind === "risk" ? "paper portfolio" : notice.kind === "nightly" ? "nightly review" : "reports"} ↗</Link>
                  </div>
                  {!read && <button className="control" type="button" onClick={() => markRead([notice.id])} disabled={!editable} aria-label={"Mark " + notice.title + " read"}>Read</button>}
                </li>;
              })}
            </ul>
          ) : (
            <div className={styles.empty}>
              <span className={styles.emptyIcon}><NoticeIcon kind="report" /></span>
              <h3>No notices in this view</h3>
              <p className="muted">Enable the relevant local preference, generate a report or open your paper portfolio. No alerts are inferred from missing data.</p>
            </div>
          )}
          <div className={styles.statusNotes}>
            <p><strong>Paper risk:</strong> {riskStatus === "off" ? "Disabled." : riskStatus === "ready" ? riskCount ? "Active local simulation conditions are shown above. Marking one read does not change the underlying risk gate." : "No current configured paper-risk conditions were triggered in the latest validated hypothetical ledger." : riskStatus === "empty" ? "No browser-local paper ledger exists." : "The local ledger cannot be validated; no risk assessment or simulated alert is created."}</p>
            <p><strong>Nightly:</strong> {nightlyStatus === "off" ? "Disabled." : nightlyStatus === "empty" ? "No locally imported review is available." : nightlyStatus === "ready" ? "Local review status shown above." : "The local review could not be validated."} <Link href="/nightly" className={styles.noticeLink}>Open nightly reviews</Link></p>
            <p><strong>Reports:</strong> Stored summaries reflect the time they were generated. Disabling report notices stops new summaries; prior ones remain until cleared.</p>
          </div>
        </section>

        <section className={styles.preferences + " panel"} aria-labelledby="notification-preferences">
          <div className={styles.sectionHeading}>
            <div><p className="eyebrow">Local consent</p><h2 id="notification-preferences">Notification preferences</h2></div>
          </div>
          <p className="muted text-sm">All categories start off. These switches never request operating-system access or create a push subscription.</p>
          <div className={styles.switches}>
            {preferences.map(({ category, title, text }) => (
              <label className={styles.preference} key={category}>
                <div><strong>{title}</strong><p>{text}</p></div>
                <span className={styles.switch}><input type="checkbox" checked={state.preferences[category]} onChange={event => toggle(category, event.target.checked)} disabled={!editable} aria-label={title} /><span aria-hidden="true" /></span>
              </label>
            ))}
          </div>
          <div className={styles.clearHistory}>
            {confirmClear ? <><p>Remove locally stored report summaries and their read markers? Actual research reports and paper records are not affected.</p><div className="flex flex-wrap gap-2">
              <button type="button" className="action" onClick={() => { setMessage(clearReportNotices() ? "Report notice history cleared." : "History could not be cleared."); setConfirmClear(false); }}>Clear summaries</button>
              <button type="button" className="control" onClick={() => setConfirmClear(false)}>Cancel</button>
            </div></> : <button className="control" type="button" onClick={() => setConfirmClear(true)} disabled={!editable || state.reportNotices.length + state.studioNotices.length === 0}>Clear report summaries</button>}
          </div>

        </section>
      </div>

      <ResearchAlerts />
      <WebPushControls />
      <PwaControls />
      <p className="muted text-xs">Local notice history, consent and read markers stay in browser storage. Clearing browser data removes them. Background daily-digest delivery requires separate owner verification, expiry-limited consent and device support. Forecasts and trading recommendations are not generated.</p>
    </div>
  );
}
