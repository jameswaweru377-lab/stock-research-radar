/** Server-only bridge. Only restricted RPC bearer material is used; no privileged Supabase key. */
import { timingSafeEqual } from "node:crypto";
import { buildDailyReport, priorNySessionCandidate, reportSessionDecision, validateDailyReport, type DailyReport } from "./daily-report";
import type { StudioSnapshot } from "./types";

export type StoreRead = { status: "stored"; report: DailyReport } | { status: "empty" | "unavailable"; report: null };
export type StoreWrite = "inserted" | "exists" | "unavailable";
export type CronResult = { status: "archived"; session: string; evidence: DailyReport["status"] } | { status: "already-stored" | "skipped" | "unavailable"; reason: string };

type ReportConfig = { url: string; publishableKey: string; token: string };
export function dailyReportConfig(env: Record<string, string | undefined> = process.env): ReportConfig | null {
  const { RADAR_STUDIO_REPORT_ENABLED: enabled, SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: publishableKey, RADAR_STUDIO_REPORT_TOKEN: token } = env;
  if (enabled !== "true" || !url || !/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(url) || !publishableKey || !/^sb_publishable_[A-Za-z0-9_-]{20,200}$/.test(publishableKey) || !token || !/^[a-f0-9]{64}$/.test(token)) return null;
  return { url: url.replace(/\/$/, ""), publishableKey, token };
}

export function cronAuthorized(authorization: string | null, secret = process.env.CRON_SECRET): boolean {
  if (!secret || !/^[A-Za-z0-9_-]{32,200}$/.test(secret) || !authorization || authorization.length !== secret.length + 7) return false;
  const actual = Buffer.from(authorization);
  const expected = Buffer.from("Bearer " + secret);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function rpc(name: "radar_studio_report_read" | "radar_studio_report_write", params: Record<string, unknown>, config: ReportConfig): Promise<unknown> {
  const response = await fetch(`${config.url}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { apikey: config.publishableKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ ...params, p_token: config.token }), cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error("Report store unavailable");
  const text = await response.text();
  if (text.length > 8192) throw new Error("Invalid report store payload");
  return JSON.parse(text);
}

export async function readStoredReport(config = dailyReportConfig()): Promise<StoreRead> {
  if (!config) return { status: "unavailable", report: null };
  try {
    const result = await rpc("radar_studio_report_read", {}, config);
    if (result === null) return { status: "empty", report: null };
    const report = validateDailyReport(result);
    if (report?.session) return { status: "stored", report };
  } catch { /* Never return provider details or secrets. */ }
  return { status: "unavailable", report: null };
}

export async function writeStoredReport(report: DailyReport, config = dailyReportConfig()): Promise<StoreWrite> {
  if (!config || !validateDailyReport(report) || !report.session) return "unavailable";
  try {
    const result = await rpc("radar_studio_report_write", { p_report: report }, config);
    return result === "inserted" || result === "exists" ? result : "unavailable";
  } catch { return "unavailable"; }
}

/** Cron never touches the research providers unless credentialed storage is available and a new session is possible. */
export async function runDailyReportCron(deps: { getSnapshot: () => Promise<StudioSnapshot>; read: () => Promise<StoreRead>; write: (report: DailyReport, snapshot: StudioSnapshot) => Promise<StoreWrite>; clock?: () => Date }): Promise<CronResult> {
  const clock = deps.clock ?? (() => new Date());
  const now = clock();
  const candidate = priorNySessionCandidate(now);
  if (!candidate) return { status: "skipped", reason: "Prior New York calendar day was a weekend." };
  try {
    const previous = await deps.read();
    if (previous.status === "unavailable") return { status: "unavailable", reason: "Report store unavailable; no research request made." };
    if (previous.status === "stored" && previous.report.session && previous.report.session >= candidate) return { status: "already-stored", reason: "Latest candidate already archived; no research request made." };
    const snapshot = await deps.getSnapshot();
    const decision = reportSessionDecision(snapshot, clock());
    if (decision.status !== "eligible" || decision.session !== candidate) return { status: "skipped", reason: "No confirmed new benchmark session. Holiday, missing or stale data possible." };
    const report = validateDailyReport(buildDailyReport(snapshot));
    if (!report || report.session !== candidate) return { status: "unavailable", reason: "Report validation rejected the evidence." };
    const written = await deps.write(report, snapshot);
    if (written === "exists") return { status: "already-stored", reason: "Session archived by another request." };
    if (written !== "inserted") return { status: "unavailable", reason: "Report could not be archived." };
    return { status: "archived", session: candidate, evidence: report.status };
  } catch { return { status: "unavailable", reason: "Report generation failed safely." }; }
}
