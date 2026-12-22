import { validateDailyReport, type DailyReport } from "./studio/daily-report";
import type { ResearchDigest } from "./research-digest";
import { paperLimits, shareValueCents, portfolioMetrics, readPortfolio } from "./paper-portfolio";

export const notificationStorageKey = "radar.notification-center.v1";
export const notificationChangeEvent = "radar:notification-center";
const maxReportNotices = 20;
const maxReadIds = 160;
type StorageLike = Pick<Storage, "getItem" | "setItem">;
export type NotificationCategory = "reports" | "risk" | "nightly";
export type NotificationPreferences = Record<NotificationCategory, boolean>;
export type ReportNotice = {
  generatedAt: string; requested: number; covered: number; stale: number;
  filings: number; filingRequested: boolean;
};
export type InboxNotice = {
  id: string;
  code: string;
  kind: "report" | "risk" | "nightly";
  severity: "info" | "attention" | "critical";
  title: string;
  detail: string;
  source: string;
  asOf: string;
  href: "/reports" | "/portfolio" | "/nightly";
};
export type StudioReportNotice = { session: string; generatedAt: string; status: "ready" | "partial"; archived: boolean };
type SavedState = { version: 1; preferences: NotificationPreferences; reportNotices: ReportNotice[]; studioNotices: StudioReportNotice[]; readIds: string[]; readAt?: Record<string,string> };
export type NotificationState = SavedState & { status: "ready" | "invalid" | "unavailable" };

const categories: NotificationCategory[] = ["reports", "risk", "nightly"];
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const count = (value: unknown, max: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
const readId = (value: unknown): value is string => typeof value === "string" && /^(report|risk|nightly):[a-z0-9._:-]{1,145}$/i.test(value);

function validTime(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value)) return false;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return false;
  return new Date(ms).toISOString() === (value.includes(".") ? value : value.replace("Z", ".000Z"));
}

export function emptyNotificationState(status: NotificationState["status"] = "ready"): NotificationState {
  return { status, version: 1, preferences: { reports: false, risk: false, nightly: false }, reportNotices: [], studioNotices: [], readIds: [] };
}

function cleanReportNotice(value: unknown): ReportNotice | null {
  if (!record(value) || !validTime(value.generatedAt) || !count(value.requested, 30) ||
      !count(value.covered, value.requested) || !count(value.stale, value.covered) ||
      !count(value.filings, 5) || typeof value.filingRequested !== "boolean" ||
      (!value.filingRequested && value.filings !== 0)) return null;
  return { generatedAt: value.generatedAt, requested: value.requested, covered: value.covered,
    stale: value.stale, filings: value.filings, filingRequested: value.filingRequested };
}

function cleanStudioNotice(value: unknown): StudioReportNotice | null {
  if (!record(value) || typeof value.session !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.session) || !validTime(value.session + "T00:00:00Z") || !validTime(value.generatedAt) || value.session > value.generatedAt.slice(0, 10) || !["ready", "partial"].includes(value.status as string) || typeof value.archived !== "boolean") return null;
  return { session: value.session, generatedAt: value.generatedAt, status: value.status as StudioReportNotice["status"], archived: value.archived };
}

export function readNotificationState(storage?: StorageLike): NotificationState {
  let raw: string | null;
  try { raw = (storage ?? window.localStorage).getItem(notificationStorageKey); }
  catch { return emptyNotificationState("unavailable"); }
  if (raw === null) return emptyNotificationState();
  try {
    if (raw.length > 64_000) throw new Error("Notification preference size exceeded");
    const value: unknown = JSON.parse(raw);
    if (!record(value) || value.version !== 1 || !record(value.preferences) ||
        !Array.isArray(value.reportNotices) || value.reportNotices.length > maxReportNotices ||
        !Array.isArray(value.readIds) || value.readIds.length > maxReadIds) throw new Error("Invalid notification state");
    const { reports, risk, nightly } = value.preferences;
    if (typeof reports !== "boolean" || typeof risk !== "boolean" || typeof nightly !== "boolean") throw new Error("Invalid notification preferences");
    const notices = value.reportNotices.map(cleanReportNotice);
    if (notices.some(item => item === null) || !value.readIds.every(readId)) throw new Error("Invalid notification entries");
    const reportNotices = notices.filter((item): item is ReportNotice => item !== null);
    if (new Set(reportNotices.map(item => item.generatedAt)).size !== reportNotices.length) throw new Error("Duplicate report notice");
    const rawStudioNotices = value.studioNotices === undefined ? [] : value.studioNotices;
    if (!Array.isArray(rawStudioNotices) || rawStudioNotices.length > maxReportNotices) throw new Error("Invalid daily report notices");
    const studioNotices = rawStudioNotices.map(cleanStudioNotice);
    if (studioNotices.some(item => item === null) || new Set(studioNotices.map(item => item?.session)).size !== studioNotices.length) throw new Error("Invalid daily report notices");
    return { status: "ready", version: 1, preferences: { reports, risk, nightly }, reportNotices, studioNotices: studioNotices as StudioReportNotice[],
      readIds: [...new Set(value.readIds as string[])],
      readAt: Object.fromEntries((value.readIds as string[]).flatMap(id => record(value.readAt) && validTime(value.readAt[id]) ? [[id, value.readAt[id]]] : [])) };
  } catch { return emptyNotificationState("invalid"); }
}

function saveState(state: NotificationState, storage?: StorageLike): boolean {
  if (state.status !== "ready") return false;
  try {
    const target = storage ?? window.localStorage;
    if (readNotificationState(target).status !== "ready") return false;
    const value: SavedState = { version: 1, preferences: state.preferences, reportNotices: state.reportNotices, studioNotices: state.studioNotices, readIds: state.readIds, readAt: state.readAt };
    target.setItem(notificationStorageKey, JSON.stringify(value));
    if (!storage) window.dispatchEvent(new Event(notificationChangeEvent));
    return true;
  } catch { return false; }
}

export function setNotificationPreference(category: NotificationCategory, enabled: boolean, storage?: StorageLike) {
  if (!categories.includes(category) || typeof enabled !== "boolean") return false;
  const state = readNotificationState(storage);
  return saveState({ ...state, preferences: { ...state.preferences, [category]: enabled } }, storage);
}

/** Store only a bounded report-ready summary and only with local in-app consent. No symbols, values or filing URLs. */
export function recordReportNotice(digest: ResearchDigest, storage?: StorageLike): boolean {
  const state = readNotificationState(storage);
  if (state.status !== "ready" || !state.preferences.reports) return false;
  const notice = cleanReportNotice({ generatedAt: digest.generatedAt, requested: digest.market.requested,
    covered: digest.market.covered, stale: digest.market.stale, filings: digest.filings.rows.length,
    filingRequested: digest.filings.issuer !== null });
  if (!notice) return false;
  const history = [...state.reportNotices.filter(item => item.generatedAt !== notice.generatedAt), notice]
    .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt)).slice(0, maxReportNotices);
  return saveState({ ...state, reportNotices: history }, storage);
}

/** Only a dated generic status, with explicit local in-app consent; never raw market or private data. */
export function recordStudioReportNotice(report: DailyReport, archived: boolean, storage?: StorageLike): boolean {
  const state = readNotificationState(storage);
  if (state.status !== "ready" || !state.preferences.reports || !validateDailyReport(report) || !report.session) return false;
  const notice = cleanStudioNotice({ session: report.session, generatedAt: report.generatedAt, status: report.status, archived });
  if (!notice) return false;
  const previous = state.studioNotices.find(item => item.session === notice.session);
  if (previous && (previous.archived || !notice.archived && previous.generatedAt >= notice.generatedAt)) return true;
  const studioNotices = [...state.studioNotices.filter(item => item.session !== notice.session), notice].sort((a,b) => b.session.localeCompare(a.session)).slice(0, maxReportNotices);
  return saveState({ ...state, studioNotices }, storage);
}

export function studioReportNoticeToInbox(item: StudioReportNotice): InboxNotice {
  return { id: "report:daily:" + item.session, code: "daily-report-ready", kind: "report", severity: item.status === "partial" ? "attention" : "info",
    title: item.archived ? "Session report found" : "Daily research report generated", detail: `US session ${item.session}. ${item.status === "partial" ? "Some evidence is missing or incomplete." : "Available evidence was checked."} ${item.archived ? "Saved session archive." : "On-demand report, not archived."}`,
    source: "Public research summary", asOf: item.generatedAt, href: "/reports" };
}

/** A read notice is visible in Older for strictly less than 24 hours. Legacy reads without a timestamp stay read but are not revived. */
export function isRecentRead(readAt: string | null | undefined, now: number): boolean {
  if (!readAt) return false;
  const stamp = Date.parse(readAt);
  return Number.isFinite(stamp) && stamp <= now && stamp > now - 86_400_000;
}

export function markNoticesRead(ids: readonly string[], storage?: StorageLike, at = new Date().toISOString()): boolean {
  const state = readNotificationState(storage);
  const readIds = [...new Set([...ids.filter(readId).slice(0, maxReadIds), ...state.readIds])].slice(0, maxReadIds);
  if (!validTime(at)) return false;
  const readAt = Object.fromEntries(readIds.flatMap(id => {
    const timestamp = state.readAt?.[id] ?? (state.readIds.includes(id) ? undefined : at);
    return timestamp ? [[id, timestamp]] : [];
  }));
  return saveState({ ...state, readIds, readAt }, storage);
}

export function clearReportNotices(storage?: StorageLike) {
  const state = readNotificationState(storage);
  return saveState({ ...state, reportNotices: [], studioNotices: [], readIds: state.readIds.filter(id => !id.startsWith("report:")), readAt: Object.fromEntries(Object.entries(state.readAt ?? {}).filter(([id]) => !id.startsWith("report:"))) }, storage);
}

export function reportNoticeToInbox(item: ReportNotice): InboxNotice {
  const incomplete = item.covered < item.requested || item.stale > 0 || item.requested === 0 || (item.filingRequested && item.filings === 0);
  return {
    id: "report:" + item.generatedAt, code: "report-ready", kind: "report", severity: incomplete ? "attention" : "info",
    title: "Research report generated",
    detail: `${item.covered} of ${item.requested} requested IEX observations returned; ${item.stale} older than 24 hours. ${item.filingRequested ? item.filings + " valid SEC filings returned." : "Filing lookup skipped."} This is a historical report summary, not a current quote.`,
    source: "Manual research digest", asOf: item.generatedAt, href: "/reports",
  };
}

/** Derive notices from the validated, replayed local paper ledger; no market prices or external calls. */
export function deriveRiskNotices(storage?: StorageLike): { status: ReturnType<typeof readPortfolio>["status"]; notices: InboxNotice[] } {
  const result = readPortfolio(storage);
  if (result.status !== "ready") return { status: result.status, notices: [] };
  const { portfolio } = result;
  const latest = portfolio.events[portfolio.events.length - 1];
  const startedAt = portfolio.events[0].at;
  const notices: InboxNotice[] = [];
  const metrics = portfolioMetrics(portfolio);
  function add(code: string, severity: InboxNotice["severity"], title: string, detail: string, asOf = latest.at, suffix = String(portfolio.events.length)) {
    notices.push({ id: "risk:" + code + ":" + startedAt + ":" + suffix, code, kind: "risk", severity, title, detail,
      source: "Browser-local paper ledger (hypothetical marks)", asOf, href: "/portfolio" });
  }
  if (portfolio.killSwitch) {
    const index = portfolio.events.findLastIndex(event => event.kind === "kill" && event.enabled);
    add("kill-switch", "critical", "Paper kill switch is active", "All simulated order actions are blocked. This does not represent a real account or broker state.",
      index >= 0 ? portfolio.events[index].at : latest.at, "kill-" + index);
  }
  if (portfolio.drawdownLatched) {
    const drawdown = Math.max(0, metrics.drawdownPercent).toFixed(2);
    add("drawdown-latch", "critical", "Paper drawdown circuit breaker latched",
      `The simulation crossed its ${paperLimits.drawdownPercent}% drawdown threshold. Current marked drawdown is ${drawdown}%; new simulated exposure is blocked. The threshold is not a guaranteed maximum loss.`,
      latest.at, "latched");
  }
  if (metrics.equityCents > 0) {
    const positionBreaches = portfolio.positions.filter(position => shareValueCents(position.quantity, position.markCents) * 100 > metrics.equityCents * paperLimits.positionPercent).length;
    const sectorBreaches = metrics.sectorExposure.filter(sector => sector.valueCents * 100 > metrics.equityCents * paperLimits.sectorPercent).length;
    if (positionBreaches) add("position-concentration", "attention", "Paper position concentration",
      `${positionBreaches} simulated position(s) exceed the ${paperLimits.positionPercent}% per-position exposure limit using hypothetical marks.`);
    if (sectorBreaches) add("sector-concentration", "attention", "Paper sector concentration",
      `${sectorBreaches} simulated sector(s) exceed the ${paperLimits.sectorPercent}% sector exposure limit using hypothetical marks.`);
  }
  return { status: "ready", notices };
}

/** No subscription is possible until a first-party authenticated push transport is implemented. */
export function backgroundPushAvailability() {
  return {
    enabled: false as const,
    reason: "An authenticated, consent-gated subscription endpoint and server push identity are not configured. No device subscription is created.",
  };
}

function validReviewTime(value: unknown): value is string {
  return typeof value === "string" && validTime(value.slice(0, 10) + "T00:00:00Z") &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
}

/** Accept only the summary fields of an already validated, manually imported review. */
export function nightlyNoticeToInbox(value: unknown): InboxNotice | null {
  if (!record(value) || typeof value.report_id !== "string" || !/^[a-f0-9]{64}$/.test(value.report_id) ||
      !validReviewTime(value.reviewed_at) || typeof value.session !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.session) ||
      !validTime(value.session + "T00:00:00Z") || typeof value.state !== "string") return null;
  const labels = { complete: "Complete", partial: "Partial", failed: "Failed", missed: "Missed", skipped: "Skipped" } as const;
  if (!Object.hasOwn(labels, value.state)) return null;
  const state = value.state as keyof typeof labels;
  const info = state === "complete" || state === "skipped";
  return {
    id: "nightly:" + value.report_id, code: "nightly-" + state, kind: "nightly", severity: info ? "info" : "attention",
    title: "Nightly review: " + labels[state],
    detail: `Imported session ${value.session}. Review state: ${labels[state]}. Supplied evidence is not independently verified. This notice reflects a manual file import, not an automated review or market signal.`,
    source: "Manually imported nightly review", asOf: value.reviewed_at, href: "/nightly",
  };
}
