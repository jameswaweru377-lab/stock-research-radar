/** Server-only durable Momentum Radar storage bridge. Uses the existing restricted report RPC token. */
import { dailyReportConfig } from "../studio/daily-report-server";
import type { MomentumAssessment, MomentumStage, MomentumRisk } from "./momentum-engine";

type Config = NonNullable<ReturnType<typeof dailyReportConfig>>;
export type StoredMomentumSignal = {
  symbol: string;
  stage: Exclude<MomentumStage, "insufficient-data">;
  score: number;
  asOf: string;
  features: Record<string, unknown>;
  riskFlags: MomentumRisk[];
  firstSeenAt: string;
  lastSeenAt: string;
  lastAlertedStage: string | null;
  lastAlertedAt: string | null;
};
export type StoredMomentumEvent = {
  id: string;
  symbol: string;
  previousStage: Exclude<MomentumStage, "insufficient-data"> | null;
  stage: Exclude<MomentumStage, "insufficient-data">;
  score: number;
  asOf: string;
  alertEligible: boolean;
  createdAt: string;
};
export type MomentumScannerStatus = {
  status: "live" | "unavailable";
  feed: "IEX";
  universeCount: number;
  freshPriceCount: number;
  candidateCount: number;
  freshBarsCount: number;
  baselineReadyCount: number;
  assessedCount: number;
  skippedCount: number;
  detectedCount: number;
  storedCount: number;
  lastRunAt: string;
  reason: string | null;
};
export type MomentumStoreRead = {
  status: "ready" | "unavailable";
  sessionDate: string | null;
  signals: StoredMomentumSignal[];
  events: StoredMomentumEvent[];
  scanner: MomentumScannerStatus | null;
  reason: string | null;
};
export type MomentumStoreWrite = {
  status: "stored" | "unavailable";
  savedCount: number;
  newEvents: Array<{ id: string; symbol: string; previousStage: string | null; stage: string; score: number; asOf: string; alertEligible: boolean }>;
};
type Dependencies = { config?: Config | null; fetcher?: typeof fetch; clock?: () => Date };
const MAX_RESPONSE_BYTES = 262_144;
const STAGES = ["unusual-activity", "early-momentum", "confirmed-breakout", "overextended", "momentum-reversal"] as const;
const RISKS = ["low-price", "low-dollar-volume", "liquidity-estimate-incomplete", "wide-spread", "spread-unavailable", "high-volatility", "low-float", "dilution-risk", "reverse-split", "binary-event", "halted", "stale-data"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SYMBOL = /^[A-Z][A-Z0-9.-]{0,14}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const empty = (reason: string): MomentumStoreRead => ({ status: "unavailable", sessionDate: null, signals: [], events: [], scanner: null, reason });
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isStage = (value: unknown): value is StoredMomentumSignal["stage"] => typeof value === "string" && STAGES.includes(value as typeof STAGES[number]);
const isTime = (value: unknown): value is string => typeof value === "string" && TIME.test(value) && Number.isFinite(Date.parse(value));
const isScore = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;

async function rpc(name: "radar_momentum_read" | "radar_momentum_record" | "radar_momentum_scanner_record", params: Record<string, unknown>, config: Config, fetcher: typeof fetch): Promise<unknown> {
  const response = await fetcher(config.url + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: { apikey: config.publishableKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ ...params, p_token: config.token }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("Momentum store unavailable");
  }
  const length = response.headers.get("content-length");
  if (length !== null && (!/^\d{1,9}$/.test(length) || Number(length) > MAX_RESPONSE_BYTES)) {
    await response.body.cancel().catch(() => undefined);
    throw new Error("Momentum store response too large");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error("Momentum store response too large");
      }
      text += decoder.decode(next.value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text) as unknown;
  } finally {
    reader.releaseLock();
  }
}

function validateSignal(value: unknown): StoredMomentumSignal | null {
  if (!isRecord(value) || !SYMBOL.test(String(value.symbol)) || !isStage(value.stage) || !isScore(value.score) ||
      !isTime(value.asOf) || !isRecord(value.features) || !Array.isArray(value.riskFlags) ||
      value.riskFlags.length > 12 || !value.riskFlags.every(flag => typeof flag === "string" && RISKS.includes(flag as typeof RISKS[number])) ||
      !isTime(value.firstSeenAt) || !isTime(value.lastSeenAt) ||
      !(value.lastAlertedStage === null || isStage(value.lastAlertedStage)) ||
      !(value.lastAlertedAt === null || isTime(value.lastAlertedAt))) return null;
  if (Date.parse(value.firstSeenAt) > Date.parse(value.lastSeenAt) || Date.parse(value.lastSeenAt) > Date.now() + 30_000) return null;
  return {
    symbol: value.symbol as string,
    stage: value.stage,
    score: value.score,
    asOf: value.asOf,
    features: value.features,
    riskFlags: value.riskFlags as MomentumRisk[],
    firstSeenAt: value.firstSeenAt,
    lastSeenAt: value.lastSeenAt,
    lastAlertedStage: value.lastAlertedStage as string | null,
    lastAlertedAt: value.lastAlertedAt as string | null,
  };
}
function validateEvent(value: unknown): StoredMomentumEvent | null {
  if (!isRecord(value) || typeof value.id !== "string" || !UUID.test(value.id) ||
      !SYMBOL.test(String(value.symbol)) || !(value.previousStage === null || isStage(value.previousStage)) ||
      !isStage(value.stage) || !isScore(value.score) || !isTime(value.asOf) ||
      typeof value.alertEligible !== "boolean" || !isTime(value.createdAt)) return null;
  return {
    id: value.id,
    symbol: value.symbol as string,
    previousStage: value.previousStage as StoredMomentumEvent["previousStage"],
    stage: value.stage,
    score: value.score,
    asOf: value.asOf,
    alertEligible: value.alertEligible,
    createdAt: value.createdAt,
  };
}

function validateScanner(value:unknown):MomentumScannerStatus|null{
 if(!isRecord(value)||!(value.status==="live"||value.status==="unavailable")||value.feed!=="IEX"||
    !Number.isSafeInteger(value.universeCount)||Number(value.universeCount)<0||
    !Number.isSafeInteger(value.freshPriceCount)||Number(value.freshPriceCount)<0||
    !Number.isSafeInteger(value.candidateCount)||Number(value.candidateCount)<0||
    !Number.isSafeInteger(value.freshBarsCount)||Number(value.freshBarsCount)<0||
    !Number.isSafeInteger(value.baselineReadyCount)||Number(value.baselineReadyCount)<0||
    !Number.isSafeInteger(value.assessedCount)||Number(value.assessedCount)<0||
    !Number.isSafeInteger(value.skippedCount)||Number(value.skippedCount)<0||
    !Number.isSafeInteger(value.detectedCount)||Number(value.detectedCount)<0||
    !Number.isSafeInteger(value.storedCount)||Number(value.storedCount)<0||
    !isTime(value.lastRunAt)||!(value.reason===null||typeof value.reason==="string"&&value.reason.length<=500))return null;
 return {
  status:value.status,feed:"IEX",universeCount:Number(value.universeCount),freshPriceCount:Number(value.freshPriceCount),
  candidateCount:Number(value.candidateCount),freshBarsCount:Number(value.freshBarsCount),
  baselineReadyCount:Number(value.baselineReadyCount),assessedCount:Number(value.assessedCount),
  skippedCount:Number(value.skippedCount),detectedCount:Number(value.detectedCount),storedCount:Number(value.storedCount),
  lastRunAt:value.lastRunAt as string,reason:value.reason as string|null,
 };
}

export function validateMomentumStoreRead(value: unknown, now = new Date()): MomentumStoreRead | null {
  if (!isRecord(value) || value.status !== "ready" || !(value.sessionDate === null || typeof value.sessionDate === "string" && DATE.test(value.sessionDate)) ||
      !Array.isArray(value.signals) || value.signals.length > 100 || !Array.isArray(value.events) || value.events.length > 100 ||
      !(value.scanner === null || value.scanner === undefined || validateScanner(value.scanner) !== null)) return null;
  const signals = value.signals.map(validateSignal);
  const events = value.events.map(validateEvent);
  if (signals.some(signal => signal === null) || events.some(event => event === null) ||
      new Set(signals.map(signal => signal?.symbol)).size !== signals.length ||
      (value.sessionDate === null && (signals.length > 0 || events.length > 0))) return null;
  if (value.sessionDate !== null) {
    const expectedSession = value.sessionDate;
    if ((signals as StoredMomentumSignal[]).some(signal => signal.asOf.slice(0, 10) !== expectedSession && !sameNewYorkSession(signal.asOf, expectedSession))) return null;
  }
  if (!Number.isFinite(now.getTime())) return null;
  return { status: "ready", sessionDate: value.sessionDate as string | null, signals: signals as StoredMomentumSignal[], events: events as StoredMomentumEvent[], scanner: validateScanner(value.scanner), reason: null };
}
function sameNewYorkSession(timestamp: string, session: string): boolean {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(timestamp));
    const value = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return value.year + "-" + value.month + "-" + value.day === session;
  } catch { return false; }
}

export async function readMomentumSignals(deps: Dependencies = {}): Promise<MomentumStoreRead> {
  const config = deps.config === undefined ? dailyReportConfig() : deps.config;
  if (!config) return empty("Private momentum storage is not enabled or configured.");
  try {
    const raw = await rpc("radar_momentum_read", {}, config, deps.fetcher ?? fetch);
    const result = validateMomentumStoreRead(raw, deps.clock?.() ?? new Date());
    return result ?? empty("Momentum storage returned invalid signal data.");
  } catch {
    return empty("Persisted momentum signals are temporarily unavailable.");
  }
}

export async function recordMomentumAssessments(assessments: MomentumAssessment[], deps: Dependencies = {}): Promise<MomentumStoreWrite> {
  const config = deps.config === undefined ? dailyReportConfig() : deps.config;
  if (!config || !Array.isArray(assessments) || assessments.length > 100) return { status: "unavailable", savedCount: 0, newEvents: [] };
  const signals = assessments.filter(item => item && item.eligible && item.stage !== "insufficient-data" &&
    item.score !== null && item.features !== null && isTime(item.asOf)).map(item => ({
      symbol: item.symbol,
      stage: item.stage,
      score: Math.round(item.score! * 10) / 10,
      asOf: new Date(item.asOf!).toISOString(),
      features: item.features!,
      riskFlags: item.riskFlags,
    }));
  if (!signals.length) return { status: "stored", savedCount: 0, newEvents: [] };
  try {
    const raw = await rpc("radar_momentum_record", { p_signals: signals }, config, deps.fetcher ?? fetch);
    if (!isRecord(raw) || raw.status !== "stored" || raw.savedCount !== signals.length || !Array.isArray(raw.newEvents) || raw.newEvents.length > signals.length) {
      return { status: "unavailable", savedCount: 0, newEvents: [] };
    }
    const events = raw.newEvents.filter((event): event is Record<string, unknown> => isRecord(event) &&
      typeof event.id === "string" && UUID.test(event.id) && typeof event.symbol === "string" && SYMBOL.test(event.symbol) &&
      (event.previousStage === null || isStage(event.previousStage)) && isStage(event.stage) && isScore(event.score) &&
      isTime(event.asOf) && typeof event.alertEligible === "boolean").map(event => ({
        id: event.id as string,
        symbol: event.symbol as string,
        previousStage: event.previousStage as string | null,
        stage: event.stage as string,
        score: event.score as number,
        asOf: event.asOf as string,
        alertEligible: event.alertEligible as boolean,
      }));
    if (events.length !== raw.newEvents.length) return { status: "unavailable", savedCount: 0, newEvents: [] };
    return { status: "stored", savedCount: raw.savedCount, newEvents: events };
  } catch {
    return { status: "unavailable", savedCount: 0, newEvents: [] };
  }
}

/** Records the most recent provider-to-scanner ingestion run for the private dashboard status. */
export async function recordMomentumScannerRun(
 status:MomentumScannerStatus,
 deps:Dependencies={},
):Promise<boolean>{
 const config=deps.config===undefined?dailyReportConfig():deps.config;
 if(!config||!validateScanner(status))return false;
 try{
  const raw=await rpc("radar_momentum_scanner_record",{p_status:status},config,deps.fetcher??fetch);
  return isRecord(raw)&&raw.status==="stored"&&raw.saved===true;
 }catch{return false;}
}
