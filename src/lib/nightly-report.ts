import { normalizeSymbol } from "./data/symbol";

export const nightlyReportEvent = "radar:nightly-review";
export const nightlyReportStorageKey = "radar.nightly-review.v1";
export const nightlyReportMaxBytes = 1_500_000;
const maxCents = 100_000_000_000;
export const nightlyStates = ["complete", "partial", "failed", "missed", "skipped", "not_due"] as const;
export type NightlyState = (typeof nightlyStates)[number];
type Timing = "on_time" | "late" | "not_due" | "not_applicable" | "unknown";
type MissingEvidence = { status: "missing" | "invalid" | "not_checked"; reason: string; source: null; retrieved_at: null; sha256: null };
type SuppliedEvidence = { status: "supplied_unverified"; reason: string; source: string; retrieved_at: string; sha256: string };
type Evidence<T> = MissingEvidence | (SuppliedEvidence & T);
type Calendar = {
  coverage_start: string; coverage_end: string; session_status: "open" | "closed";
  open_at: string | null; close_at: string | null; closed_reason: string | null;
  previous_session: string | null; previous_close_at: string | null;
};
type Benchmark = {
  symbol: string; currency: "USD"; adjustment_method: "split_adjusted_close";
  previous_close: string; previous_as_of: string; session_close: string; session_as_of: string;
};
type Fill = { symbol: string; side: "buy" | "sell"; quantity: number; price_cents: number; fee_cents: number; at: string };
type Paper = {
  opening_equity_cents: number; opening_as_of: string; closing_equity_cents: number; closing_as_of: string;
  cash_flows_cents: 0; fees_included: true; fill_count: number; gross_cents: number; fees_cents: number; fills: Fill[];
};
type Strategy = {
  as_of: string; asset: string; benchmark: string; fold_count: number; mechanical_pass: boolean; research_qualified: false;
  rejection_reasons: string[];
};
type Comparison = { benchmark_return_percent: string; paper_return_percent: string; difference_percentage_points: string; basis: string };
export type NightlyReport = {
  schema_version: 1; report_type: "nightly_review"; user_attested_authorized: true; live_execution: false; automatic_strategy_changes: false;
  session: string; exchange: "NYSE"; timezone: "America/New_York"; reviewed_at: string; state: NightlyState; timing: Timing; report_id: string;
  calendar: Evidence<Calendar>; benchmark: Evidence<Benchmark>; paper: Evidence<Paper>; strategy: Evidence<Strategy>;
  comparison: Comparison | null; inputs: { calendar_sha256: string | null; evidence_sha256: string | null; strategy_sha256: string | null };
};
type StorageLike = Pick<Storage, "getItem" | "setItem">;
export type NightlyReportRead = { status: "ready"; report: NightlyReport } | { status: "empty" | "invalid" | "unavailable" };

const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 500 && !/[\u0000-\u001f]/.test(value);
const hash = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const optionalHash = (value: unknown): value is string | null => value === null || hash(value);
function day(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
function instant(value: unknown): value is string {
  return typeof value === "string" && day(value.slice(0, 10)) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
}
const ny = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/New_York" });
function nyDay(value: string) {
  const parts = ny.formatToParts(new Date(value));
  return ["year", "month", "day"].map(key => parts.find(part => part.type === key)?.value ?? "").join("-");
}
const integer = (value: unknown, min = 0, max = maxCents): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
const symbol = (value: unknown): value is string => typeof value === "string" && normalizeSymbol(value) === value;
const price = (value: unknown): value is string => typeof value === "string" && /^\d{1,8}(?:\.\d{1,12})?$/.test(value) && Number(value) > 0;
const sameTime = (first: unknown, second: string | null): first is string => instant(first) && second !== null && Date.parse(first) === Date.parse(second);

function base(value: unknown, reviewedAt: string): MissingEvidence | SuppliedEvidence | null {
  if (!record(value) || !text(value.reason)) return null;
  if (value.status === "supplied_unverified" && text(value.source) && instant(value.retrieved_at) && Date.parse(value.retrieved_at) <= Date.parse(reviewedAt) && hash(value.sha256)) {
    return { status: value.status, reason: value.reason, source: value.source, retrieved_at: value.retrieved_at, sha256: value.sha256 };
  }
  if ((value.status === "missing" || value.status === "invalid" || value.status === "not_checked") &&
      value.source === null && value.retrieved_at === null && value.sha256 === null) {
    return { status: value.status, reason: value.reason, source: null, retrieved_at: null, sha256: null };
  }
  return null;
}

function calendarOf(value: unknown, reviewedAt: string, session: string): Evidence<Calendar> | null {
  const evidence = base(value, reviewedAt);
  if (!evidence || !record(value) || evidence.status !== "supplied_unverified") return evidence as MissingEvidence | null;
  const { coverage_start, coverage_end, session_status, open_at, close_at, closed_reason, previous_session, previous_close_at } = value;
  if (!day(coverage_start) || !day(coverage_end) || coverage_start > session || session > coverage_end) return null;
  if (previous_session !== null || previous_close_at !== null) {
    if (!day(previous_session) || previous_session < coverage_start || previous_session >= session || !instant(previous_close_at) || nyDay(previous_close_at) !== previous_session) return null;
  }
  if (session_status === "open") {
    if (!instant(open_at) || !instant(close_at) || nyDay(open_at) !== session || nyDay(close_at) !== session ||
      Date.parse(open_at) >= Date.parse(close_at) || closed_reason !== null) return null;
    return { ...evidence, coverage_start, coverage_end, session_status, open_at, close_at, closed_reason: null, previous_session, previous_close_at };
  }
  if (session_status === "closed" && open_at === null && close_at === null && text(closed_reason)) {
    return { ...evidence, coverage_start, coverage_end, session_status, open_at, close_at, closed_reason, previous_session, previous_close_at };
  }
  return null;
}

function benchmarkOf(value: unknown, reviewedAt: string, calendar: Evidence<Calendar>): Evidence<Benchmark> | null {
  const evidence = base(value, reviewedAt);
  if (!evidence || !record(value) || evidence.status !== "supplied_unverified") return evidence as MissingEvidence | null;
  if (calendar.status !== "supplied_unverified" || !calendar.close_at || Date.parse(evidence.retrieved_at) < Date.parse(calendar.close_at)) return null;
  const { symbol: ticker, currency, adjustment_method, previous_close, previous_as_of, session_close, session_as_of } = value;
  if (!symbol(ticker) || currency !== "USD" || adjustment_method !== "split_adjusted_close" ||
      !price(previous_close) || !price(session_close) || !sameTime(previous_as_of, calendar.previous_close_at) || !sameTime(session_as_of, calendar.close_at)) return null;
  return { ...evidence, symbol: ticker, currency, adjustment_method, previous_close, previous_as_of, session_close, session_as_of };
}

function paperOf(value: unknown, reviewedAt: string, calendar: Evidence<Calendar>): Evidence<Paper> | null {
  const evidence = base(value, reviewedAt);
  if (!evidence || !record(value) || evidence.status !== "supplied_unverified") return evidence as MissingEvidence | null;
  if (calendar.status !== "supplied_unverified" || !calendar.open_at || !calendar.close_at || Date.parse(evidence.retrieved_at) < Date.parse(calendar.close_at)) return null;
  const { opening_equity_cents, opening_as_of, closing_equity_cents, closing_as_of, cash_flows_cents, fees_included, fill_count, gross_cents, fees_cents, fills } = value;
  if (!integer(opening_equity_cents, 1) || !integer(closing_equity_cents) || !sameTime(opening_as_of, calendar.previous_close_at) ||
      !sameTime(closing_as_of, calendar.close_at) || cash_flows_cents !== 0 || fees_included !== true || !integer(fill_count, 0, 2000) ||
      !integer(gross_cents) || !integer(fees_cents) || !Array.isArray(fills) || fills.length !== fill_count) return null;
  const rows: Fill[] = [];
  let gross = 0, fees = 0;
  for (const fill of fills) {
    if (!record(fill) || !symbol(fill.symbol) || (fill.side !== "buy" && fill.side !== "sell") || !integer(fill.quantity, 1, 1_000_000) ||
      !integer(fill.price_cents, 1, 10_000_000) || !integer(fill.fee_cents, 0, fill.quantity * fill.price_cents) || !instant(fill.at) ||
      Date.parse(fill.at) < Date.parse(calendar.open_at) || Date.parse(fill.at) > Date.parse(calendar.close_at)) return null;
    gross += fill.quantity * fill.price_cents; fees += fill.fee_cents;
    if (!integer(gross) || !integer(fees)) return null;
    rows.push({ symbol: fill.symbol, side: fill.side, quantity: fill.quantity, price_cents: fill.price_cents, fee_cents: fill.fee_cents, at: fill.at });
  }
  if (gross !== gross_cents || fees !== fees_cents) return null;
  return { ...evidence, opening_equity_cents, opening_as_of, closing_equity_cents, closing_as_of, cash_flows_cents, fees_included, fill_count, gross_cents, fees_cents, fills: rows };
}

function strategyOf(value: unknown, reviewedAt: string, calendar: Evidence<Calendar>, session: string): Evidence<Strategy> | null {
  const evidence = base(value, reviewedAt);
  if (!evidence || !record(value) || evidence.status !== "supplied_unverified") return evidence as MissingEvidence | null;
  if (calendar.status !== "supplied_unverified" || !calendar.close_at || Date.parse(evidence.retrieved_at) < Date.parse(calendar.close_at)) return null;
  const { as_of, asset, benchmark, fold_count, mechanical_pass, research_qualified, rejection_reasons } = value;
  if (as_of !== session || !symbol(asset) || !symbol(benchmark) || !integer(fold_count, 1, 10000) ||
      typeof mechanical_pass !== "boolean" || research_qualified !== false ||
      !Array.isArray(rejection_reasons) || rejection_reasons.length > 50 || !rejection_reasons.every(text)) return null;
  return { ...evidence, as_of, asset, benchmark, fold_count, mechanical_pass, research_qualified, rejection_reasons };
}

function comparisonOf(value: unknown, benchmark: Evidence<Benchmark>, paper: Evidence<Paper>): Comparison | null | undefined {
  if (benchmark.status !== "supplied_unverified" || paper.status !== "supplied_unverified") return value === null ? null : undefined;
  if (!record(value) || !text(value.basis)) return undefined;
  const reference = (Number(benchmark.session_close) / Number(benchmark.previous_close) - 1) * 100;
  const hypothetical = (paper.closing_equity_cents / paper.opening_equity_cents - 1) * 100;
  const validates = (raw: unknown, expected: number): raw is string =>
    typeof raw === "string" && /^-?\d{1,24}\.\d{6}$/.test(raw) && Number.isFinite(Number(raw)) &&
    Math.abs(Number(raw) - expected) <= Math.max(.000001, Math.abs(expected) * 1e-12);
  const { benchmark_return_percent, paper_return_percent, difference_percentage_points, basis } = value;
  if (!validates(benchmark_return_percent, reference) || !validates(paper_return_percent, hypothetical) || !validates(difference_percentage_points, hypothetical - reference)) return undefined;
  return { benchmark_return_percent, paper_return_percent, difference_percentage_points, basis };
}

export function parseNightlyReport(value: unknown): NightlyReport | null {
  if (!record(value) || value.schema_version !== 1 || value.report_type !== "nightly_review" || value.user_attested_authorized !== true ||
      value.live_execution !== false || value.automatic_strategy_changes !== false || value.exchange !== "NYSE" || value.timezone !== "America/New_York" ||
      !day(value.session) || !instant(value.reviewed_at) || !hash(value.report_id)) return null;
  const { session, reviewed_at, report_id } = value;
  const calendar = calendarOf(value.calendar, reviewed_at, session);
  if (!calendar) return null;
  const benchmark = benchmarkOf(value.benchmark, reviewed_at, calendar);
  const paper = paperOf(value.paper, reviewed_at, calendar);
  const strategy = strategyOf(value.strategy, reviewed_at, calendar, session);
  if (!benchmark || !paper || !strategy) return null;
  const sources = [benchmark.status, paper.status, strategy.status];
  let state: NightlyState, timing: Timing;
  if (calendar.status !== "supplied_unverified") {
    if (calendar.status === "not_checked" || sources.some(source => source !== "not_checked")) return null;
    state = "failed"; timing = "unknown";
  } else if (calendar.session_status === "closed") {
    if (sources.some(source => source !== "not_checked")) return null;
    state = "skipped"; timing = "not_applicable";
  } else if (Date.parse(reviewed_at) < Date.parse(calendar.close_at!)) {
    if (sources.some(source => source !== "not_checked")) return null;
    state = "not_due"; timing = "not_due";
  } else {
    if (sources.includes("not_checked")) return null;
    timing = nyDay(reviewed_at) > session ? "late" : "on_time";
    state = sources.includes("invalid") ? "failed" : sources.every(status => status === "supplied_unverified") ? "complete" : timing === "late" ? "missed" : "partial";
  }
  if (state !== value.state || timing !== value.timing) return null;
  const comparison = comparisonOf(value.comparison, benchmark, paper);
  if (comparison === undefined || !record(value.inputs) ||
      !optionalHash(value.inputs.calendar_sha256) || !optionalHash(value.inputs.evidence_sha256) || !optionalHash(value.inputs.strategy_sha256)) return null;
  return {
    schema_version: 1, report_type: "nightly_review", user_attested_authorized: true, live_execution: false, automatic_strategy_changes: false,
    session, exchange: "NYSE", timezone: "America/New_York", reviewed_at, report_id, state, timing, calendar, benchmark, paper, strategy, comparison,
    inputs: { calendar_sha256: value.inputs.calendar_sha256, evidence_sha256: value.inputs.evidence_sha256, strategy_sha256: value.inputs.strategy_sha256 },
  };
}

export function readNightlyReport(storage?: StorageLike): NightlyReportRead {
  let raw: string | null;
  try { raw = (storage ?? window.localStorage).getItem(nightlyReportStorageKey); }
  catch { return { status: "unavailable" }; }
  if (raw === null) return { status: "empty" };
  try {
    if (raw.length > nightlyReportMaxBytes) return { status: "invalid" };
    const report = parseNightlyReport(JSON.parse(raw));
    return report ? { status: "ready", report } : { status: "invalid" };
  } catch { return { status: "invalid" }; }
}

export function saveNightlyReport(value: unknown, storage?: StorageLike): boolean {
  try {
    const report = parseNightlyReport(value);
    if (!report) return false;
    const target = storage ?? window.localStorage;
    const raw = JSON.stringify(report);
    if (raw.length > nightlyReportMaxBytes) return false;
    target.setItem(nightlyReportStorageKey, raw);
    return true;
  } catch { return false; }
}
