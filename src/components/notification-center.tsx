"use client";
import { PageCover } from "./page-cover";

import Link from "next/link";
import {LoadingSkeleton} from "./loading-skeleton";
import {useMemo,useState,useSyncExternalStore} from "react";
import {useDismissMenu} from "./dismissible-details";
import {
  clearReportNotices, deriveRiskNotices, emptyNotificationState,
  markNoticesRead, nightlyNoticeToInbox, notificationChangeEvent, notificationStorageKey, readNotificationState,
  reportNoticeToInbox, studioReportNoticeToInbox, setNotificationPreference, type InboxNotice, type NotificationCategory, type NotificationState,
} from "@/lib/notification-preferences";
import { portfolioStorageKey } from "@/lib/paper-portfolio";
import { nightlyReportEvent, nightlyReportStorageKey, readNightlyReport } from "@/lib/nightly-report";
import { ServerAlertSettings } from "./server-alert-settings";
import { NotificationDeliverySettings } from "./notification-delivery-settings";
import { markServerNotifications, useServerNotifications } from "./server-notification-inbox";
import { WebPushControls } from "./web-push-controls";
import {ChartPriceAlertList} from "./chart-price-alerts";
import { ResearchAlerts } from "./research-alerts";
import { PwaControls } from "./pwa-controls";
import styles from "./notification-center.module.css";

// Deleting hides a notice on this browser. shortcut: the database gives the owner no delete right, so server rows stay there (marked read) until the monthly prune; add a delete grant to remove them for good.
const goneKey = "radar.notifications.hidden.v1";
type Gone = { before: number; ids: string[] };
const noGone: Gone = { before: 0, ids: [] };
const goneEvent = "radar:notifications-hidden";
const subscribeGone = (callback: () => void) => { window.addEventListener("storage", callback); window.addEventListener(goneEvent, callback); return () => { window.removeEventListener("storage", callback); window.removeEventListener(goneEvent, callback); }; };
const readGone = () => { try { return localStorage.getItem(goneKey) ?? ""; } catch { return ""; } };
function parseGone(raw: string): Gone {
  try { const v = JSON.parse(raw); if (v && typeof v.before === "number" && Array.isArray(v.ids)) return { before: v.before, ids: v.ids.filter((id: unknown) => typeof id === "string").slice(-500) }; } catch { /* nothing saved */ }
  return noGone;
}

type RiskStatus = ReturnType<typeof deriveRiskNotices>["status"] | "off";
type NightlyStatus = "off" | "empty" | "ready" | "unavailable" | "invalid";
type Snapshot = { state: NotificationState; riskStatus: RiskStatus; nightlyStatus: NightlyStatus; notices: InboxNotice[] };
const serverSnapshot = JSON.stringify({ state: emptyNotificationState(), riskStatus: "off", nightlyStatus: "off", notices: [] } satisfies Snapshot);
const EAT = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });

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

export function NotificationCenter({ settings = false }: { settings?: boolean } = {}) {
  const { state, riskStatus, nightlyStatus, notices }: Snapshot = JSON.parse(useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot));
  const [filter, setFilter] = useState<"all" | "alerts" | "prices" | "reports" | "research">("all");
  const [page, setPage] = useState(0);
  const { state: server } = useServerNotifications(page);
  const [message, setMessage] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [menu, setMenu] = useState<string | null>(null), [confirmAll, setConfirmAll] = useState(false);
  useDismissMenu(menu !== null, () => setMenu(null));
  const rawGone = useSyncExternalStore(subscribeGone, readGone, () => ""), gone = useMemo(() => parseGone(rawGone), [rawGone]);
  const hide = (next: Gone) => { try { localStorage.setItem(goneKey, JSON.stringify(next)); window.dispatchEvent(new Event(goneEvent)); } catch { setMessage("Could not save the delete on this device."); } };
  const [weekAgo] = useState(() => Date.now() - 7 * 864e5);
  const editable = state.status === "ready";
  const unread = notices.filter(notice => !state.readIds.includes(notice.id));
  const serverUnread = server?.unread ?? 0;
  type Item = { id: string; title: string; body: string; time: string; href: string; open: string; unread: boolean; label: string; tone: "ok" | "stale" | "error"; source: string; read: () => void };
  const serverItems: Item[] = (server?.rows ?? []).map(row => ({ id: "s:" + row.id, title: row.title, body: row.body, time: row.created_at, href: row.url, open: "Open", unread: !row.read_at, label: row.title === "Radar test notification" ? "System test" : "Alert", tone: row.title === "Radar test notification" ? "ok" : "stale", source: row.data.source,
    read: () => { void markServerNotifications(row.id).catch(() => setMessage("Read status could not be saved.")); } }));
  const localItems: Item[] = notices.map(notice => ({ id: notice.id, title: notice.title, body: notice.detail, time: notice.asOf, href: notice.href, open: notice.kind === "risk" ? "Open paper portfolio" : notice.kind === "nightly" ? "Open nightly review" : "Open reports",
    unread: !state.readIds.includes(notice.id), label: notice.severity === "critical" ? "Risk" : notice.severity === "attention" ? "Review" : "Report", tone: notice.severity === "critical" ? "error" : notice.severity === "attention" ? "stale" : "ok", source: notice.source, read: () => markRead([notice.id]) }));
  const items = (filter === "alerts" ? serverItems : filter === "reports" ? localItems : [...serverItems, ...localItems]).filter(item => Date.parse(item.time) > weekAgo && Date.parse(item.time) > gone.before && !gone.ids.includes(item.id)).sort((a, b) => b.time.localeCompare(a.time)); // older than 7 days is hidden, not deleted
  const totalUnread = serverUnread + unread.length;
  function markAll() {
    if (unread.length) markRead(unread.map(notice => notice.id));
    if (serverUnread) void markServerNotifications().catch(() => setMessage("Read status could not be saved."));
  }
  const riskCount = notices.filter(notice => notice.kind === "risk").length;

  function remove(item: { id: string; unread: boolean; read: () => void }) { if (item.unread) item.read(); hide({ ...gone, ids: [...gone.ids, item.id].slice(-500) }); setMenu(null); }
  function removeAll() { markAll(); hide({ before: Math.max(gone.before, ...items.map(item => Date.parse(item.time))), ids: [] }); setConfirmAll(false); setMessage("All notifications deleted."); }
  function toggle(category: NotificationCategory, enabled: boolean) {
    setMessage(setNotificationPreference(category, enabled) ? "Local notification preference saved." : "Preference could not be saved. No new notification collection was enabled.");
  }
  function markRead(ids: string[]) {
    setMessage(markNoticesRead(ids) ? "Notices marked as read." : "Read status could not be saved.");
  }

  return (
    <div className="d-stack d-tight">
      <PageCover kind={settings ? "good" : "shop"} shape="dots" title={settings ? "Choose your alerts" : "Notifications"} lede={settings ? "Pick what you want to hear about and where it should reach you." : totalUnread > 0 ? `${totalUnread} unread` : "Everything is read."}>
        {settings ? <Link className="d-btn" href="/notifications">Back to notifications</Link> : <>
          <button type="button" className="d-btn" onClick={markAll} disabled={totalUnread === 0}>Mark all read</button>
          {confirmAll ? <><button type="button" className="d-btn" onClick={removeAll}>Yes, delete all</button><button type="button" className="d-btn" onClick={() => setConfirmAll(false)}>Cancel</button></> : <button type="button" className="d-btn" onClick={() => setConfirmAll(true)} disabled={items.length === 0}>Delete all</button>}
          <Link className="d-btn" href="/notifications/settings" aria-label="Notification settings" title="Notification settings">Settings</Link></>}
      </PageCover>
      {!editable && !settings && (
        <p className={styles.notice + " panel"} role="status">{state.status === "invalid" ? "Saved notification preferences on this device could not be read, so they were left unchanged." : "This browser cannot save notification history on this device."}</p>
      )}
      {message && <p className={styles.message} role="status">{message}</p>}

      {settings&&<><ServerAlertSettings/><NotificationDeliverySettings/></>}
      {!settings ? <>
        <section className={styles.inbox + " panel"} aria-label="Notifications">
          <div className={styles.filters} role="group" aria-label="Filter notifications">
            {([["all", "All"], ["alerts", "Market alerts"], ["prices", "Price alerts"], ["reports", "Reports"], ["research", "Research changes"]] as const).map(([kind, label]) => (
              <button type="button" key={kind} aria-pressed={filter === kind} onClick={() => setFilter(kind)} className={styles.filter}>{label}</button>
            ))}
          </div>
          {filter === "prices" ? <ChartPriceAlertList embedded/> : filter === "research" ? <ResearchAlerts mode="history"/> : items.length ? (
            <ul className={styles.notices}>
              {items.map(item => <li key={item.id} data-read={!item.unread} data-severity={item.tone === "error" ? "critical" : item.tone === "stale" ? "attention" : "info"}>
                  <div className={styles.noticeBody}>
                    <div className={styles.noticeMeta}>
                      <span className="badge" data-status={item.tone}>{item.label}</span>
                      {item.unread && <span className={styles.unread}>Unread</span>}
                      <time className="muted" dateTime={item.time}>{EAT.format(new Date(item.time))} EAT</time>
                      <span className={styles.menuWrap} data-menu>
                        <button type="button" className={styles.kebab} aria-label={"Actions for " + item.title} aria-haspopup="menu" aria-expanded={menu === item.id} onClick={() => setMenu(menu === item.id ? null : item.id)}>⋮</button>
                        {menu === item.id && <div className={styles.menu} role="menu">
                          {item.unread && <button type="button" role="menuitem" onClick={() => { item.read(); setMenu(null); }}>Mark as read</button>}
                          <button type="button" role="menuitem" onClick={() => remove(item)}>Delete</button>
                        </div>}
                      </span>
                    </div>
                    <h3>{item.title}</h3>
                    <p>{item.body}</p>
                    <Link href={item.href} className={styles.noticeLink}>{item.open} ↗</Link>
                  </div>
                </li>)}
            </ul>
          ) : server === undefined && filter !== "reports" ? <LoadingSkeleton rows={4} label="Loading notifications"/> : (
            <div className={styles.empty}>
              <span className={styles.emptyIcon}><NoticeIcon kind="report" /></span>
              <h3>You&apos;re all caught up</h3>
              <p className="muted">Alerts about your watchlist, big movers and upcoming events will show up here.</p>
            </div>
          )}
          {filter !== "prices" && filter !== "research" && filter !== "reports" && server?.rows.length === 25 && <div className="flex gap-2 pt-3"><button className="control" type="button" onClick={() => setPage(p => p + 1)}>Older</button>{page > 0 && <button className="control" type="button" onClick={() => setPage(p => p - 1)}>Newer</button>}</div>}
          </section>
          {filter === "all" && <ResearchAlerts mode="history" hideEmpty/>}
          </> : <>
          <details className={styles.statusNotes}><summary>Notice sources &amp; status</summary>
            <p><strong>Paper risk:</strong> {riskStatus === "off" ? "Disabled." : riskStatus === "ready" ? riskCount ? "Active local simulation conditions are shown above. Marking one read does not change the underlying risk gate." : "No current configured paper-risk conditions were triggered in the latest validated hypothetical ledger." : riskStatus === "empty" ? "No browser-local paper ledger exists." : "The local ledger cannot be validated; no risk assessment or simulated alert is created."}</p>
            <p><strong>Nightly:</strong> {nightlyStatus === "off" ? "Disabled." : nightlyStatus === "empty" ? "No locally imported review is available." : nightlyStatus === "ready" ? "Local review status shown above." : "The local review could not be validated."} <Link href="/nightly" className={styles.noticeLink}>Open nightly reviews</Link></p>
            <p><strong>Reports:</strong> Stored summaries reflect the time they were generated. Disabling report notices stops new summaries; prior ones remain until cleared.</p>
          </details>

        <section className={styles.preferences + " panel"} aria-labelledby="notification-preferences">
          <div className={styles.sectionHeading}>
            <h2 id="notification-preferences">Inbox categories</h2>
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
      <details className="panel terminal-content-card"><summary>Research alerts</summary><ResearchAlerts mode="settings"/></details>
      <details className="panel terminal-content-card" open><summary>Phone push device consent</summary><WebPushControls /></details>
      <details className="panel terminal-content-card"><summary>App and device</summary><PwaControls /></details>
      </>}

    </div>
  );
}
