/** Owner-only historical research. Server-side provider and backend credentials never enter the browser. */
import { createHash } from "node:crypto";
import { researchSymbols } from "../data/seed";
import { resolveBackendHealthEndpoint } from "../backend-client";
import { MAX_REPORT_BYTES, parseBacktestReport, type ParsedBacktestReport } from "../backtest-report";
import { getAlpacaHistory, toHistoryCsv, type HistoryRow } from "../history-feed";

const DAY = 86_400_000;
const COOLDOWN_MS = 120_000;
const SOURCE = "Alpaca IEX USD daily bars (split-adjusted)";
const BENCHMARK = "SPY";
const ADJUSTMENT = "split_adjusted_ohlcv";
const symbols = new Set<string>(researchSymbols);
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const noStore = { "Cache-Control": "private, no-store, max-age=0", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff" };
type Env = Record<string, string | undefined>;
type Range = { start: string; end: string };
type Input = { symbol: string; authorized: true; confirm_research_only: true };
type Config = { endpoint: URL; researchToken: string; owner: string; accountBase: string; accountKey: string; cookieName: string };
type Options = { env?: Env; fetcher?: typeof fetch; history?: typeof getAlpacaHistory; now?: () => Date };
class ResearchError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

function configuration(env: Env): Config | null {
  const endpoint = resolveBackendHealthEndpoint(env.RADAR_BACKEND_ORIGIN);
  const researchToken = env.RADAR_RESEARCH_API_TOKEN ?? "";
  const owner = env.RADAR_RESEARCH_OWNER_ID ?? "";
  const accountBase = (env.SUPABASE_URL ?? "").trim().replace(/\/$/, "");
  const accountKey = (env.SUPABASE_PUBLISHABLE_KEY ?? "").trim();
  if (env.RADAR_ONLINE_BACKTEST_ENABLED !== "true" ||
      env.ALPACA_HISTORY_ENABLED !== "true" || !env.ALPACA_API_KEY || !env.ALPACA_API_SECRET ||
      env.RADAR_CLOUD_SYNC_ENABLED !== "true" ||
      !endpoint || !/^[!-~]{32,256}$/.test(researchToken) || !UUID.test(owner) ||
      !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(accountBase) ||
      !/^sb_publishable_[A-Za-z0-9_-]{20,200}$/.test(accountKey)) return null;
  return { endpoint: new URL("/v1/research/walk-forward", endpoint), researchToken, owner: owner.toLowerCase(),
    accountBase, accountKey, cookieName: env.NODE_ENV === "production" ? "__Secure-radar-account" : "radar-account" };
}

function sameOrigin(request: Request, required: boolean) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  return ((!required && origin === null) || origin === new URL(request.url).origin) &&
    (site === null || site === "same-origin");
}
function accountToken(request: Request, cfg: Config): string {
  const cookies = (request.headers.get("cookie") ?? "").split(";").map(p => p.trim()).filter(p => p.startsWith(cfg.cookieName + "="));
  const token = cookies.length === 1 ? cookies[0].slice(cfg.cookieName.length + 1) : "";
  if (token.length > 3500 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
    throw new ResearchError("Sign in to the owner account, then check readiness again.", 401);
  }
  return token;
}

function jsonMedia(headers: Headers) {
  return headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() === "application/json";
}
async function limitedJson(body: Request | Response, max: number): Promise<unknown> {
  if (!jsonMedia(body.headers)) throw new ResearchError("JSON is required.", 415);
  const length = body.headers.get("content-length");
  if (length !== null && (!/^\d{1,12}$/.test(length) || Number(length) > max)) {
    void body.body?.cancel().catch(() => undefined);
    throw new ResearchError("Input exceeds its size limit.", 413);
  }
  if (!body.body) throw new ResearchError("JSON body required.", 400);
  const reader = body.body.getReader();
  const buffer = new Uint8Array(max);
  let size = 0;
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      if (size + item.value.byteLength > max) throw new ResearchError("Input exceeds its size limit.", 413);
      buffer.set(item.value, size); size += item.value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, size)));
  } catch (error) {
    if (error instanceof ResearchError) throw error;
    throw new ResearchError("Invalid JSON body.", 400);
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function verifyOwner(cfg: Config, token: string, fetcher: typeof fetch): Promise<void> {
  let response: Response;
  let user: unknown;
  try {
    response = await fetcher(cfg.accountBase + "/auth/v1/user", {
      method: "GET", headers: { apikey: cfg.accountKey, Authorization: "Bearer " + token, Accept: "application/json" },
      cache: "no-store", redirect: "manual", credentials: "omit", signal: AbortSignal.timeout(9000),
    });
    if (response.status === 401 || response.status === 403) {
      void response.body?.cancel().catch(() => undefined);
      throw new ResearchError("Your account session is not valid. Sign in again.", 401);
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new ResearchError("Account verification is temporarily unavailable.", 503);
    }
    user = await limitedJson(response, 65_536);
  } catch (error) {
    if (error instanceof ResearchError && error.status === 401) throw error;
    throw new ResearchError("Account verification is temporarily unavailable.", 503);
  }
  // Match the account endpoint's existing verification and MFA limitations. Do not decode/trust a client JWT.
  if (!object(user) || typeof user.id !== "string" || !UUID.test(user.id) || user.id.toLowerCase() !== cfg.owner ||
      user.is_anonymous !== false || user.role !== "authenticated" ||
      typeof user.email !== "string" || user.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) ||
      typeof user.email_confirmed_at !== "string" || !Number.isFinite(Date.parse(user.email_confirmed_at)) ||
      (Array.isArray(user.factors) && user.factors.some(f => object(f) && f.status === "verified"))) {
    throw new ResearchError("Historical evaluation requires the configured verified owner account.", 403);
  }
}

async function readInput(request: Request): Promise<Input> {
  if ((request.headers.get("content-encoding") ?? "identity").toLowerCase() !== "identity") {
    throw new ResearchError("Compressed requests are not accepted.", 415);
  }
  const input = await limitedJson(request, 4096);
  if (!object(input) || Object.keys(input).length !== 3 ||
      typeof input.symbol !== "string" || !symbols.has(input.symbol) ||
      input.authorized !== true || input.confirm_research_only !== true) {
    throw new ResearchError("Choose one supported research symbol and confirm authorized data use and research-only evaluation.", 400);
  }
  return { symbol: input.symbol, authorized: true, confirm_research_only: true };
}

export function researchHistoryRange(now: Date): Range {
  const nyDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year:"numeric", month:"2-digit", day:"2-digit" }).format(now);
  const end = Date.parse(nyDay + "T00:00:00Z") - DAY;
  const day = (ms: number) => new Date(ms).toISOString().slice(0,10);
  return { start: day(end - 1095 * DAY), end: day(end) };
}

function validPrice(n: number) {
  return Number.isFinite(n) && n > 0 && /^\d{1,8}(?:\.\d{1,12})?$/.test(String(n));
}
function validateRows(rows: HistoryRow[], symbol: string, range: Range) {
  // 252 training + three 63-observation evaluation folds. The exchange calendar itself is not yet verified.
  if (rows.length < 441 || rows.length > 800) throw new Error("Insufficient or excessive observations.");
  let previous = "";
  for (const row of rows) {
    const ms = Date.parse(row.date + "T00:00:00Z");
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0,10) !== row.date ||
        row.symbol !== symbol || row.date < range.start || row.date > range.end ||
        row.date <= previous || (previous && ms - Date.parse(previous) > 7 * DAY) ||
        [0,6].includes(new Date(ms).getUTCDay()) ||
        ![row.open,row.high,row.low,row.close].every(validPrice) ||
        row.high < Math.max(row.open,row.close,row.low) || row.low > Math.min(row.open,row.close,row.high) ||
        !Number.isSafeInteger(row.volume) || row.volume <= 0 || row.volume > 99_999_999_999_999) {
      throw new Error("Invalid or missing daily observations.");
    }
    previous = row.date;
  }
  if (Date.parse(rows[0].date) - Date.parse(range.start) > 7 * DAY ||
      Date.parse(range.end) - Date.parse(rows[rows.length - 1].date) > 7 * DAY) throw new Error("Incomplete source coverage.");
}

export function prepareHistoricalResearch(symbol: string, asset: HistoryRow[], benchmark: HistoryRow[], range: Range, now: Date) {
  const expected = researchHistoryRange(now);
  if (!symbols.has(symbol) || range.start !== expected.start || range.end !== expected.end) throw new Error("Unsupported research window.");
  validateRows(asset, symbol, range);
  validateRows(benchmark, BENCHMARK, range);
  if (asset.length !== benchmark.length || asset.some((r,i) => r.date !== benchmark[i].date)) throw new Error("Asset and benchmark observations do not align.");
  // No forward filling, resampling, inferred holidays, or deletion of unmatched observations.
  return { asset: symbol, benchmark: BENCHMARK, source: SOURCE, retrieved_at: now.toISOString(),
    kind: "historical", adjustment_method: ADJUSTMENT, authorized: true, confirm_research_only: true,
    csv_text: toHistoryCsv([...asset, ...benchmark]) };
}

// Match the fixed Python evaluator configuration. Dates must refer to the exact
// forwarded daily observations, not merely a report with the same source labels.
function validEvaluationSchedule(report: ParsedBacktestReport, rows: HistoryRow[]) {
  const train = 252, test = 63;
  const folds = Math.floor((rows.length - train)/test);
  return folds >= 3 && report.folds.length === folds && report.curve.length === folds*test &&
    report.curve.every((point,i) => point.date === rows[train+i].date) &&
    report.folds.every((fold,i) => {
      const start = train + i*test;
      return fold.trainSessions === train && fold.testSessions === test &&
        fold.trainStart === rows[start-train].date && fold.trainEnd === rows[start-1].date &&
        fold.testStart === rows[start].date && fold.testEnd === rows[start+test-1].date &&
        (fold.selected.length === 0 || [[10,50],[20,100],[50,200]].some(([fast,slow]) => fold.selected[0] === fast && fold.selected[1] === slow));
    }) && report.folds.reduce((sum,fold) => sum+fold.fills,0) === report.fillCount;
}

function answer(data: Record<string, unknown>, status = 200, extra: Record<string,string> = {}) {
  return Response.json({ ...data, liveExecution: false }, { status, headers: { ...noStore, ...extra } });
}
function errorAnswer(error: unknown) {
  if (error instanceof ResearchError) return answer({ status: "unavailable", message: error.message }, error.status,
    error.status === 429 ? { "Retry-After": "120" } : {});
  return answer({ status: "unavailable", message: "Historical research is temporarily unavailable. No orders were placed." }, 503);
}

/** Rate limiting is per warm server instance, not a distributed provider quota.
 * Backend additionally limits concurrent evaluations, and no public session can use this route.
 */
export function createOnlineBacktestHandlers(options: Options = {}) {
  const { env = process.env, fetcher = fetch, history = getAlpacaHistory, now = () => new Date() } = options;
  let busy = false;
  let allowedAt = 0;

  async function GET(request: Request) {
    try {
      if (!sameOrigin(request, false)) throw new ResearchError("Same-origin requests only.", 403);
      const cfg = configuration(env);
      if (!cfg) throw new ResearchError("Online evaluation is disabled until the owner account, historical feed and private research service are configured. Offline report import remains available.", 503);
      await verifyOwner(cfg, accountToken(request, cfg), fetcher);
      return answer({ status: "ready", message: "Owner verified and local configuration ready. Data and research service will be checked when you run a test." });
    } catch (error) { return errorAnswer(error); }
  }

  async function POST(request: Request) {
    try {
      if (!sameOrigin(request, true)) throw new ResearchError("Same-origin requests only.", 403);
      const cfg = configuration(env);
      if (!cfg) throw new ResearchError("Online evaluation is disabled until secure owner, data and backend setup is complete.", 503);
      const token = accountToken(request, cfg);
      const input = await readInput(request);
      await verifyOwner(cfg, token, fetcher);
      if (busy || now().getTime() < allowedAt) throw new ResearchError("A test is already running or the two-minute evaluation cooldown is active. Try again later.", 429);
      busy = true;
      allowedAt = now().getTime() + COOLDOWN_MS;
      try {
        const range = researchHistoryRange(now());
        // Wait for both to settle even if either provider request fails.
        const [asset, benchmark] = await Promise.allSettled([
          history({ symbol: input.symbol, ...range }), history({ symbol: BENCHMARK, ...range }),
        ]);
        if (asset.status !== "fulfilled" || benchmark.status !== "fulfilled") {
          throw new ResearchError("Authorized IEX history is unavailable or incomplete. No evaluation was run.", 422);
        }
        const retrieved = now();
        let payload: ReturnType<typeof prepareHistoricalResearch>;
        try { payload = prepareHistoricalResearch(input.symbol, asset.value, benchmark.value, range, retrieved); }
        catch { throw new ResearchError("Historical observations failed alignment, data quality or coverage checks. No evaluation was run.", 422); }
        const requestBody = JSON.stringify(payload);
        if (new TextEncoder().encode(requestBody).byteLength > 512*1024) throw new ResearchError("Historical evidence exceeds the evaluation size limit.", 422);
        let output: unknown;
        try {
          const response = await fetcher(cfg.endpoint, {
            method: "POST", headers: { Authorization: "Bearer " + cfg.researchToken, Accept: "application/json", "Content-Type": "application/json" },
            body: requestBody, redirect: "manual", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(30_000),
          });
          if (!response.ok) {
            void response.body?.cancel().catch(() => undefined);
            if (response.status === 429) throw new ResearchError("The private research service is busy. Try again after the cooldown.", 429);
            if (response.status === 422) throw new ResearchError("The research service rejected the historical observations or evaluation requirements.", 422);
            throw new Error("Backend unavailable.");
          }
          output = await limitedJson(response, MAX_REPORT_BYTES);
        } catch (error) {
          if (error instanceof ResearchError && [429,422].includes(error.status)) throw error;
          throw new ResearchError("The private research service is unavailable or not securely configured.", 502);
        }
        try {
          if (!object(output) || output.mode !== "research-only" || output.liveExecution !== false) throw new Error();
          const report = parseBacktestReport(JSON.stringify(output.report));
          if (report.status !== "historical_import_unverified" || report.asset !== input.symbol ||
              report.benchmarkSymbol !== BENCHMARK || report.source !== SOURCE || report.adjustment !== ADJUSTMENT ||
              report.universe !== "absent" || report.sessions !== asset.value.length ||
              report.first !== asset.value[0].date || report.last !== asset.value.at(-1)?.date ||
              !validEvaluationSchedule(report, asset.value) ||
              Date.parse(report.importedAt) !== retrieved.getTime() ||
              report.sha !== createHash("sha256").update(payload.csv_text).digest("hex")) throw new Error();
          return answer({ status: "ok", report });
        } catch { throw new ResearchError("The evaluation report failed source, provenance or safety checks. No report is displayed.", 502); }
      } finally { busy = false; }
    } catch (error) { return errorAnswer(error); }
  }
  return { GET, POST };
}
