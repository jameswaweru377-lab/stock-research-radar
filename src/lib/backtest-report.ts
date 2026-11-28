const LIMIT = 2_000_000;
const MAX_ROWS = 20_000;
export const MAX_REPORT_BYTES = LIMIT;
type Obj = Record<string, unknown>;
function object(value: unknown): Obj {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid report object.");
  return value as Obj;
}
function string(value: unknown, max = 500): string {
  if (typeof value !== "string" || value.trim() === "" || value.length > max) throw new Error("Invalid report text.");
  return value;
}
function numeral(value: unknown): number {
  if (typeof value !== "string" || !/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value) || !Number.isFinite(Number(value))) throw new Error("Invalid report metric.");
  return Number(value);
}
function nonnegative(value: unknown): number {
  const n = numeral(value); if (n < 0) throw new Error("Invalid negative metric."); return n;
}
function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > MAX_ROWS) throw new Error("Invalid report count.");
  return value;
}
function day(value: unknown): string {
  const v = string(value, 10);
  const t = Date.parse(v + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== v) throw new Error("Invalid report date.");
  return v;
}
function list(value: unknown, max = MAX_ROWS): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new Error("Invalid report list or size."); return value;
}
function nullable(value: unknown) { return value === null ? null : numeral(value); }
function metrics(value: unknown) {
  const v = object(value);
  const result = { initial: nonnegative(v.initial_equity), ending: nonnegative(v.ending_equity), total: numeral(v.total_return), cagr: numeral(v.cagr), volatility: nullable(v.annualized_volatility), sharpe: nullable(v.sharpe), drawdown: nonnegative(v.max_drawdown) };
  if (result.initial <= 0 || result.drawdown > 1 || (result.volatility !== null && result.volatility < 0) || result.cagr < -1 || result.total < -1) throw new Error("Metric outside valid range.");
  return result;
}
export function parseBacktestReport(raw: string) {
  if (new TextEncoder().encode(raw).byteLength > LIMIT) throw new Error("Report exceeds 2 MB.");
  const v = object(JSON.parse(raw));
  if (v.schema_version !== 1 || v.report_type !== "historical_walk_forward" || v.live_execution !== false || v.research_qualified !== false || !["synthetic", "historical_import_unverified"].includes(String(v.status))) throw new Error("Only version 1 research-only walk-forward reports are supported.");
  const provenance = object(v.provenance);
  const sha = string(provenance.sha256, 64);
  if (!/^[a-f0-9]{64}$/i.test(sha) || provenance.currency !== "USD" || provenance.user_attested_authorized !== true) throw new Error("Missing report provenance or authorization attestation.");
  const importedAt = string(provenance.retrieved_at, 80);
  if (!Number.isFinite(Date.parse(importedAt))) throw new Error("Invalid retrieval timestamp.");
  const first = day(provenance.first_session), last = day(provenance.as_of);
  if (first > last) throw new Error("Inconsistent source date range.");
  const universe = object(v.universe);
  if (universe.complete_universe_verified !== false) throw new Error("Complete universe verification is not supported.");
  const strategy = metrics(v.strategy), benchmark = metrics(v.benchmark_metrics);
  const curve = list(v.equity_curve).map(item => { const row = object(item); return { date: day(row.date), equity: nonnegative(row.equity), bench: nonnegative(row.benchmark_equity) }; });
  if (curve.length < 2 || curve.some((r, i) => r.date < first || r.date > last || (i > 0 && r.date <= curve[i - 1].date))) throw new Error("Invalid equity series date order.");
  const folds = list(v.folds, 500).map(item => {
    const f = object(item);
    const selected = f.selected === null ? [] : list(f.selected, 2).map(count);
    if (f.selected !== null && (selected.length !== 2 || selected[0] < 1 || selected[0] >= selected[1])) throw new Error("Invalid selected strategy parameters.");
    const row = { trainStart: day(f.train_start), trainEnd: day(f.train_end), testStart: day(f.test_start), testEnd: day(f.test_end), trainSessions: count(f.train_sessions), testSessions: count(f.test_sessions), selected, testReturn: numeral(f.test_return), fills: count(f.test_fills) };
    if (row.trainStart > row.trainEnd || row.trainEnd >= row.testStart || row.testStart > row.testEnd || row.trainStart < first || row.testEnd > last) throw new Error("Overlapping or invalid training/test dates.");
    return row;
  });
  if (!folds.length || folds.some((f,i) => i > 0 && f.testStart <= folds[i - 1].testEnd)) throw new Error("Missing or overlapping test folds.");
  const fillCount = list(v.fills).map(item => { const f = object(item); if (day(f.signal_date) >= day(f.execution_date) || !["BUY", "SELL"].includes(String(f.side))) throw new Error("Invalid fill chronology."); return f; }).length;
  const reasons = list(v.rejection_reasons, 100).map(x => string(x));
  const limitations = list(v.limitations, 100).map(x => string(x, 1200));
  if (!limitations.length || typeof v.mechanical_pass !== "boolean") throw new Error("Missing evaluation limitations.");
  return { status: String(v.status), asset: string(v.asset, 25), benchmarkSymbol: string(v.benchmark, 25), source: string(provenance.source, 2048), importedAt, first, last, adjustment: string(provenance.adjustment_method, 100), sha, sessions: count(provenance.session_count), universe: string(universe.status, 100), strategy, benchmark, curve, folds, fillCount, reasons, limitations, mechanicalPass: v.mechanical_pass, turnover: nonnegative(v.turnover), costs: nonnegative(v.commissions) + nonnegative(v.spread_cost) + nonnegative(v.slippage_cost), haltedOn: v.halted_on === null ? null : day(v.halted_on) };
}
export type ParsedBacktestReport = ReturnType<typeof parseBacktestReport>;
