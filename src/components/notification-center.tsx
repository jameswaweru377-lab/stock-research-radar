"use client";
import { PageCover } from "./page-cover";

import Link from "next/link";
import {LoadingSkeleton} from "./loading-skeleton";
import {useEffect,useMemo,useState,useSyncExternalStore} from "react";
import {useDismissMenu} from "./dismissible-details";
import {
  clearReportNotices, isRecentRead, markNoticesRead, setNotificationPreference, type InboxNotice, type NotificationCategory,
} from "@/lib/notification-preferences";
import { getSnapshot, serverSnapshot, subscribe, type Snapshot } from "./local-notices";
import { ServerAlertSettings } from "./server-alert-settings";
import { NotificationDeliverySettings } from "./notification-delivery-settings";
import { markServerNotifications, useServerNotifications, type ServerRow } from "./server-notification-inbox";
import { MarketRecapBody } from "./market-recap-notice";
import { WebPushControls } from "./web-push-controls";
import {ChartPriceAlertList, useActivePriceAlertCount} from "./chart-price-alerts";
import { ResearchAlerts, useResearchUnreadCount } from "./research-alerts";
import { PwaControls } from "./pwa-controls";
import styles from "./notification-center.module.css";

// Deleting hides a notice on this browser. shortcut: the database gives the owner no delete right, so server rows stay there (marked read) until the monthly prune; add a delete grant to remove them for good.
const goneKey = "radar.notifications.hidden.v1";
type Gone = { before: number; ids: string[] };
const noGone: Gone = { before: 0, ids: [] };
function deleteThroughNow(previous: number, timestamps: readonly string[]) {
  return Math.max(previous, Date.now(), ...timestamps.map(stamp => Date.parse(stamp)));
}
const goneEvent = "radar:notifications-hidden";
const subscribeGone = (callback: () => void) => { window.addEventListener("storage", callback); window.addEventListener(goneEvent, callback); return () => { window.removeEventListener("storage", callback); window.removeEventListener(goneEvent, callback); }; };
const readGone = () => { try { return localStorage.getItem(goneKey) ?? ""; } catch { return ""; } };
function parseGone(raw: string): Gone {
  try { const v = JSON.parse(raw); if (v && typeof v.before === "number" && Array.isArray(v.ids)) return { before: v.before, ids: v.ids.filter((id: unknown) => typeof id === "string").slice(-500) }; } catch { /* nothing saved */ }
  return noGone;
}

const EAT = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });

const preferences = [
  { category: "reports", title: "Research reports", text: "Record a dated, generic summary when you view a session report or generate a research digest. No tickers or price values are saved." },
  { category: "risk", title: "Paper risk controls", text: "Show active local simulation kill switch, drawdown latch and concentration notices when you open or refresh this center." },
  { category: "nightly", title: "Nightly reviews", text: "Show status from a manually imported review artifact. Does not schedule or run a report." },
] satisfies { category: NotificationCategory; title: string; text: string }[];


const momentumStages = new Map([
  ["early-momentum", "early momentum"],
  ["confirmed-breakout", "confirmed breakout"],
  ["momentum-reversal", "momentum reversal"],
]);

function momentumNotice(row: ServerRow, symbol: string | undefined) {
  if (!symbol || row.kind !== "runner" || row.data.source !== "Momentum Radar" || row.data.signal !== "momentum") return;
  const {stage, score} = row.data;
  const label = typeof stage === "string" ? momentumStages.get(stage) : undefined;
  if (label && typeof score === "number" && Number.isFinite(score) && score >= 0 && score <= 100) {
    return `${symbol} · ${label} (score ${Math.round(score)}/100)`;
  }
}

function stockMoveHeadline(title:string,symbol:string|undefined){
  if(!symbol)return null;
  const [ticker,percent,...extra]=title.trim().split(/\s+/);
  if(ticker!==symbol||extra.length||!/^[-+]\d{1,5}(?:\.\d{1,2})?%$/.test(percent??""))return null;
  const value=Number(percent.slice(0,-1));
  return {percent,direction:value>0?"up":value<0?"down":"flat"};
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
  const [filter, setFilter] = useState<"all" | "older" | "alerts" | "prices" | "reports" | "research">("all");
  const [page, setPage] = useState(0);
  const reportView = filter === "reports";
  const olderView = filter === "older";
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  const { state: server } = useServerNotifications(reportView ? 0 : page, olderView ? "older" : "unread");
  const priceCount = useActivePriceAlertCount(), researchCount = useResearchUnreadCount();
  const [message, setMessage] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [menu, setMenu] = useState<string | null>(null), [confirmAll, setConfirmAll] = useState(false);
  useDismissMenu(menu !== null, () => setMenu(null));
  const rawGone = useSyncExternalStore(subscribeGone, readGone, () => ""), gone = useMemo(() => parseGone(rawGone), [rawGone]);
  const hide = (next: Gone) => { try { localStorage.setItem(goneKey, JSON.stringify(next)); window.dispatchEvent(new Event(goneEvent)); } catch { setMessage("Could not save the delete on this device."); } };
  const editable = state.status === "ready";
  const unread = notices.filter(notice => !state.readIds.includes(notice.id));
  const serverUnread = server?.unread ?? 0;
  type Item = { id: string; title: string; body: string; time: string; href: string; open: string; unread: boolean; readAt?: string | null; label: string; tone: "ok" | "stale" | "error"; source: string; layout?: "stock" | "momentum" | "recap" | "session" | "event"; symbol?: string; momentum?: string; recapData?: ServerRow["data"]; read: () => void };
  const serverItems: Item[] = (server?.rows ?? []).map(row => {
    const isTest = row.kind === "test" || row.title === "Radar test notification";
    const symbol = typeof row.symbol === "string" && row.symbol === row.symbol.trim() && /^[A-Z][A-Z0-9.-]{0,14}$/.test(row.symbol) ? row.symbol : undefined;
    const momentum = momentumNotice(row, symbol);
    const layout = isTest ? undefined : momentum ? "momentum" : row.kind === "digest" ? "recap" : row.kind === "event" ? "event" :
      row.kind === "watchlist-move" || row.kind === "runner" ? "stock" : undefined;
    return { id: "s:" + row.id, title: row.title, body: row.body, time: row.created_at, href: row.url, open: "Open",
      unread: !row.read_at, readAt: row.read_at, label: isTest ? "System test" : "Alert", tone: isTest ? "ok" : "stale", source: row.data.source, layout,
      recapData: layout === "recap" ? row.data : undefined,
      symbol, momentum,
      read: () => { void markServerNotifications(row.id).then(() => { setPage(0); setNow(Date.now()); }).catch(() => setMessage("Read status could not be saved.")); } };
  });
  const localItems: Item[] = notices.map(notice => ({ id: notice.id, title: notice.title, body: notice.detail, time: notice.asOf, href: notice.href, open: notice.kind === "risk" ? "Open paper portfolio" : notice.kind === "nightly" ? "Open nightly review" : "Open reports",
    unread: !state.readIds.includes(notice.id), readAt: state.readAt?.[notice.id], label: notice.severity === "critical" ? "Risk" : notice.severity === "attention" ? "Review" : "Report", tone: notice.severity === "critical" ? "error" : notice.severity === "attention" ? "stale" : "ok", source: notice.source,
    layout: notice.kind === "report" && notice.code === "daily-report-ready" ? "session" : undefined, read: () => markRead([notice.id]) }));
  const byTime = (a: Item, b: Item) => b.time.localeCompare(a.time);
  const visible = (item: Item) => Date.parse(item.time) > gone.before && !gone.ids.includes(item.id);
  const savedLocal = localItems.filter(visible);
  const inView = (item: Item) => olderView ? !item.unread && isRecentRead(item.readAt, now) : item.unread;
  const byViewTime = (a: Item, b: Item) => olderView ? (b.readAt ?? "").localeCompare(a.readAt ?? "") || byTime(a,b) : byTime(a,b);
  const localInView = savedLocal.filter(inView).sort(byViewTime);
  const localPage = localInView.slice(page * 25, (page + 1) * 25);
  const serverPage = serverItems.filter(visible).filter(inView);
  const items = (filter === "alerts" ? serverPage : reportView ? localPage : [...serverPage, ...localPage]).sort(byViewTime);
  const lanes = [
    {key:"updates", label:"Individual alerts and reports", items:items.filter(item => item.layout !== "recap")},
    {key:"recaps", label:"Market recaps", items:items.filter(item => item.layout === "recap")},
  ].filter(lane => lane.items.length > 0);
  const totalUnread = serverUnread + savedLocal.filter(item => item.unread).length;
  const counts = {all:totalUnread, older:0, alerts:serverUnread, prices:priceCount, reports:savedLocal.filter(item => item.unread).length, research:researchCount};
  const countNames = {all:"unread inbox notices",older:"older messages",alerts:"unread market alerts",prices:"active price alerts",reports:"unread report notices",research:"unread research changes"};
  const canPage = filter === "all" || olderView || filter === "alerts" || reportView;
  const hasOlder = (!reportView && server?.rows.length === 25) || (filter !== "alerts" && localInView.length > (page + 1) * 25);
  function markAll() {
    if (unread.length) markRead(unread.map(notice => notice.id));
    if (serverUnread) void markServerNotifications().then(() => { setPage(0); setNow(Date.now()); }).catch(() => setMessage("Read status could not be saved."));
  }
  const riskCount = notices.filter(notice => notice.kind === "risk").length;

  function remove(item: { id: string; unread: boolean; read: () => void }) { if (item.unread) item.read(); hide({ ...gone, ids: [...gone.ids, item.id].slice(-500) }); setMenu(null); }
  function removeAll() { markAll(); hide({ before: deleteThroughNow(gone.before, items.map(item => item.time)), ids: [] }); setConfirmAll(false); setMessage("All notifications deleted."); }
  function toggle(category: NotificationCategory, enabled: boolean) {
    setMessage(setNotificationPreference(category, enabled) ? "Local notification preference saved." : "Preference could not be saved. No new notification collection was enabled.");
  }
  function markRead(ids: string[]) {
    if (markNoticesRead(ids)) { setMessage("Notices marked as read."); setPage(0); setNow(Date.now()); }
    else setMessage("Read status could not be saved.");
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
        <section className={styles.inbox} aria-labelledby="notification-inbox-title">
          <header className={styles.inboxHead}>
            <div>
              <p className={styles.inboxKicker}>Activity feed</p>
              <h2 id="notification-inbox-title">Alert inbox</h2>
            </div>
            <div className={styles.filters} role="group" aria-label="Filter notifications">
              {([["all", "All"], ["older", "Older messages"], ["alerts", "Market alerts"], ["prices", "Price alerts"], ["reports", "Reports"], ["research", "Research changes"]] as const).map(([kind, label]) => (
                <button type="button" key={kind} aria-pressed={filter === kind} onClick={() => {setFilter(kind);setPage(0);setMenu(null);setNow(Date.now());}} className={styles.filter}>
                  {label}{counts[kind] > 0 && <span className={styles.filterCount} aria-label={counts[kind] + " " + countNames[kind]}>{counts[kind]}</span>}
                </button>
              ))}
            </div>
          </header>
          {olderView && <p className={styles.archiveNote}>Read messages disappear from this inbox 24 hours after they are read.</p>}
          {filter === "prices" ? <ChartPriceAlertList embedded/> : filter === "research" ? <ResearchAlerts mode="history"/> : items.length ? (
            <div className={styles.alertLanes} data-split={lanes.length === 2}>
            {lanes.map(lane => <ul key={lane.key} className={styles.notices + " " + styles.alertLane} aria-label={lane.label} data-alert-lane={lane.key}>
              {lane.items.map(item => {
                const headline=item.layout==="stock"?stockMoveHeadline(item.title,item.symbol):null;
                const stockHref=(item.layout==="stock" || item.layout==="momentum") && item.symbol ? "/stocks/"+encodeURIComponent(item.symbol) : null;
                const researchChange=item.layout==="event"&&/\bresearch status changed\b/i.test(item.title);
                return <li key={item.id} className={stockHref ? styles.stockAlertCard : undefined} data-read={!item.unread} data-severity={item.tone === "error" ? "critical" : item.tone === "stale" ? "attention" : "info"}>
                  {stockHref&&<Link className={styles.stockAlertLink} href={stockHref} aria-label={"View "+item.symbol+" stock overview"} prefetch={false} onClick={() => { if(item.unread) item.read(); }}/>}
                  <div data-layout={item.layout} data-move-tone={headline?.direction} className={item.layout ? styles.noticeBody + " " + styles.editorial : styles.noticeBody}>
                    <div className={styles.noticeMeta}>
                      {item.layout === "stock" || item.layout === "momentum" || item.layout === "recap" || item.layout === "session"
                        ? <span className={styles.noticeType}>{item.layout === "stock" || item.layout === "momentum" ? "Stock move" : item.layout === "session" ? "Session review" : item.title === "Pre-market movers" ? "Pre-market recap" : "Overnight recap"}</span>
                        : researchChange ? <span className={styles.noticeType}>Research change</span>
                        : <span className="badge" data-status={item.tone}>{item.layout === "event" && item.symbol ? item.symbol : item.label}</span>}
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
                    {item.momentum ? <h3 className={styles.momentumHeadline}>{item.momentum}</h3> : <>
                    {headline ? <h3 className={styles.stockHeadline} aria-label={item.title}>
                      <span className={styles.stockTicker} aria-hidden="true">{item.symbol}</span>
                      <span className={styles.stockChange} data-move-headline={headline.direction}>{headline.percent}</span>
                    </h3> : item.layout==="session" ? <div className={styles.reportHeadline}>
                      <span className={styles.reportMark}><NoticeIcon kind="report"/></span><h3>{item.title}</h3>
                    </div> : <h3>{item.title}</h3>}
                    {item.layout === "session" && <span className={styles.evidenceStatus} data-partial={item.tone === "stale"}>{item.tone === "stale" ? "Evidence incomplete" : "Available evidence checked"}</span>}
                    {item.layout === "recap" && item.recapData ? <MarketRecapBody body={item.body} data={item.recapData}/> : <p>{item.body}</p>}
                    {item.layout === "event" ? <>
                      <div className={styles.editorialFooter}>
                        <span>{item.source}</span>
                        <div className={styles.editorialActions}>
                          <Link href={item.href} onClick={() => { if(item.unread) item.read(); }} className="d-btn">{researchChange?"Review source evidence":"Open alert"}</Link>
                        </div>
                      </div>
                    </> : item.layout === "recap" || item.layout === "session" ? <div className={styles.editorialFooter}>
                      <span>{item.source}</span>
                      <Link href={item.href} onClick={() => { if(item.unread) item.read(); }} className={styles.noticeLink}>{item.layout === "recap" ? "View market recap" : "Open report"}</Link>
                    </div> : item.layout === "stock" ? null : <Link href={item.href} onClick={() => { if(item.unread) item.read(); }} className={styles.noticeLink}>{item.open} ↗</Link>}
                    </>}
                  </div>
                </li>;
              })}
            </ul>)}
            </div>
          ) : server === undefined && filter !== "reports" ? <LoadingSkeleton rows={4} label="Loading notifications"/> : (
            <div className={styles.empty}>
              <span className={styles.emptyIcon}><NoticeIcon kind="report" /></span>
              <h3>{olderView ? "No older messages" : "You’re all caught up"}</h3>
              <p className="muted">{olderView ? "Read messages are kept here for 24 hours." : "Alerts about your watchlist, big movers and upcoming events will show up here."}</p>
            </div>
          )}
          {canPage && (hasOlder || page > 0) && <nav className={styles.inboxPages} aria-label="Notification pages">
            {page > 0 && <button className="control" type="button" onClick={() => {setPage(p => p - 1);setMenu(null);}}>Previous page</button>}
            <span>Page {page + 1}</span>
            {hasOlder && <button className="control" type="button" onClick={() => {setPage(p => p + 1);setMenu(null);}}>Next page</button>}
          </nav>}
          </section>
          {filter === "all" && <details className={styles.researchArchive}>
            <summary>Browse research changes</summary>
            <ResearchAlerts mode="history" hideEmpty/>
          </details>}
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
