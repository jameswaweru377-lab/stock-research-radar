/** Company lifecycle phase, version lifecycle-v1. The rules, thresholds and order are fixed in
 * docs/LIFECYCLE_PHASE_SPEC.md; change them only in a new version. Pure functions, no I/O.
 * Inputs are company totals in USD (never per-share figures or share counts), so stock
 * splits cannot change a label. A missing figure is unknown, never zero. */
import type { SecFinancialFact } from "./types";

export const LIFECYCLE_VERSION = "lifecycle-v1" as const;
export type LifecyclePhase = "startup" | "hyper-growth" | "operating-leverage" | "capital-return" | "decline";
export const PHASE_ORDER: readonly LifecyclePhase[] = ["startup", "hyper-growth", "operating-leverage", "capital-return", "decline"];
export const PHASE_LABEL: Record<LifecyclePhase, string> = {
  startup: "Startup", "hyper-growth": "Hyper growth", "operating-leverage": "Operating leverage",
  "capital-return": "Capital return", decline: "Decline",
};

/** One fiscal year. `dividends`, `buybacks` and `acquisitions` are null when unknown; the
 * caller sets 0 only when the company never reports that item (spec: "never reported"). */
export type PhaseYear = {
  end: string; revenue: number | null; operatingIncome: number | null; operatingCashFlow: number | null;
  capex: number | null; dividends: number | null; buybacks: number | null; acquisitions: number | null;
  revenueTag?: string | null;
};
/** `years` newest first and already consecutive (each ending about a year before the last). */
export type LifecycleInput = { years: readonly PhaseYear[]; sic?: string | null; entityType?: string | null };
export type LifecycleMetrics = {
  /** Yearly revenue growth over 3 years (2 when only three reports exist), percent. */
  growth: number | null; growthYears: number | null; growth1y: number | null;
  /** Median operating margin of the latest three years, percent. */
  marginMedian: number | null; marginLatest: number | null;
  /** Operating margin change, percentage points. */
  marginTrend: number | null;
  /** Dividends plus buybacks over operating cash flow, latest three years, percent. */
  cashReturn: number | null;
  fcfPositiveYears: number | null; revenue: number | null;
  /** Dividends plus buybacks in the latest year, USD. */
  cashReturnedLatest: number | null;
};
export type LifecycleStatus = "labelled" | "unclear" | "not-labelled";
export type LifecycleResult = {
  version: typeof LIFECYCLE_VERSION; status: LifecycleStatus; phase: LifecyclePhase | null;
  confidence: "high" | "low" | null; reason: string; flags: string[]; metrics: LifecycleMetrics;
  fiscalYearEnds: string[];
  previous: { status: LifecycleStatus; phase: LifecyclePhase | null } | null;
  movement: "same" | "moved" | "moved-back" | null;
};

export const STARTUP_MAX_REVENUE = 50e6;
const DAY = 86_400_000;
const emptyMetrics = (): LifecycleMetrics => ({ growth: null, growthYears: null, growth1y: null, marginMedian: null, marginLatest: null, marginTrend: null, cashReturn: null, fcfPositiveYears: null, revenue: null, cashReturnedLatest: null });
const num = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
const round1 = (v: number) => Math.round(v * 10) / 10;
/** Rounded to 1e-6 so a value exactly on a threshold is not lost to floating-point error. */
const exact = (v: number) => Math.round(v * 1e6) / 1e6;
const pct = (v: number) => (v > 0 ? "+" : "") + round1(v).toFixed(1) + "%";
const pts = (v: number) => (v > 0 ? "+" : "") + round1(v).toFixed(1) + " points";
const usd = (v: number) => "$" + (Math.abs(v) >= 1e9 ? round1(v / 1e9) + "B" : round1(v / 1e6) + "M");

export function isFinancialSic(sic: string | null | undefined): boolean {
  if (!sic || !/^\d{4}$/.test(sic)) return false;
  const code = Number(sic);
  return code >= 6000 && code <= 6799;
}

const fcf = (y: PhaseYear) => num(y.operatingCashFlow) && num(y.capex) ? y.operatingCashFlow - y.capex : null;
const margin = (y: PhaseYear) => num(y.revenue) && y.revenue > 0 && num(y.operatingIncome) ? exact(y.operatingIncome / y.revenue * 100) : null;
function median3(a: number, b: number, c: number) { return [a, b, c].sort((x, y) => x - y)[1]; }

type Core = Omit<LifecycleResult, "previous" | "movement">;
function result(status: LifecycleStatus, phase: LifecyclePhase | null, reason: string, flags: string[], metrics: LifecycleMetrics, years: readonly PhaseYear[], confidence: "high" | "low" | null): Core {
  return { version: LIFECYCLE_VERSION, status, phase, confidence: status === "labelled" ? confidence : null, reason, flags, metrics, fiscalYearEnds: years.map(y => y.end) };
}

function classifyCore(input: LifecycleInput): Core {
  const ys = input.years.slice(0, 4);
  if (isFinancialSic(input.sic)) return result("not-labelled", null, "Financial company or fund: revenue and operating margin are not comparable, so no phase is assigned.", [], emptyMetrics(), ys, null);
  if (input.entityType && input.entityType !== "operating") return result("not-labelled", null, "Not an operating company, so no phase is assigned.", [], emptyMetrics(), ys, null);
  if (!ys.length) return result("unclear", null, "No annual report is available.", [], emptyMetrics(), ys, null);
  const t = ys[0], n = ys.length, m = emptyMetrics(), flags: string[] = [];
  m.revenue = t.revenue;
  const margins = ys.map(margin);
  m.marginLatest = margins[0];
  const fcfs = ys.slice(0, 3).map(fcf);
  if (n >= 3 && fcfs.every(num)) m.fcfPositiveYears = fcfs.filter(v => (v as number) > 0).length;
  const three = ys.slice(0, 3);
  if (n >= 3 && three.every(y => num(y.dividends) && num(y.buybacks) && num(y.operatingCashFlow))) {
    const returned = three.reduce((s, y) => s + (y.dividends as number) + (y.buybacks as number), 0);
    const cash = three.reduce((s, y) => s + (y.operatingCashFlow as number), 0);
    if (cash > 0) m.cashReturn = exact(returned / cash * 100);
  }
  if (num(t.dividends) && num(t.buybacks)) m.cashReturnedLatest = t.dividends + t.buybacks;

  // Flags lower confidence; they never change the rule outcome.
  for (let i = 0; i + 1 < margins.length; i++) {
    const a = margins[i], b = margins[i + 1];
    if (num(a) && num(b) && Math.abs(a - b) >= 15) { flags.push("One-off suspected: the operating margin moved 15 points or more in one year."); break; }
  }
  for (let i = 0; i + 1 < ys.length; i++) {
    const a = ys[i], b = ys[i + 1];
    if (a.revenueTag && b.revenueTag && a.revenueTag !== b.revenueTag && num(a.revenue) && num(b.revenue) && b.revenue > 0 && Math.abs(a.revenue / b.revenue - 1) > 0.5) {
      flags.push("Revenue line changed with a jump above 50%; growth may not be like for like."); break;
    }
  }
  const neverRevenue = ys.every(y => y.revenue === null);
  const startup = num(t.operatingIncome) && t.operatingIncome < 0 && num(fcfs[0]) && fcfs[0] < 0 &&
    ((num(t.revenue) && t.revenue < STARTUP_MAX_REVENUE) || neverRevenue);
  const confidence = (): "high" | "low" => n >= 4 && flags.length === 0 ? "high" : "low";
  if (startup) {
    if (neverRevenue) flags.push("No revenue reported.");
    const why = neverRevenue ? "No revenue reported" : "Revenue of " + usd(t.revenue as number);
    return result("labelled", "startup", why + ", with an operating loss and negative free cash flow in the latest year.", flags, m, ys, confidence());
  }
  if (n < 3) return result("unclear", null, "Too little history: " + n + " annual report" + (n === 1 ? "" : "s") + "; the growth rules need three or more.", flags, m, ys, null);

  const k = n >= 4 ? 3 : 2, base = ys[k];
  if (!num(t.revenue) || t.revenue <= 0 || !num(base.revenue) || base.revenue <= 0)
    return result("unclear", null, "Revenue is missing, zero or negative in a year the growth rule needs.", flags, m, ys, null);
  m.growth = exact((Math.pow(t.revenue / base.revenue, 1 / k) - 1) * 100);
  m.growthYears = k;
  const prior = ys[1];
  if (num(prior.revenue) && prior.revenue > 0) m.growth1y = exact((t.revenue / prior.revenue - 1) * 100);
  const [m0, m1, m2, m3] = margins;
  if (num(m0) && num(m1) && num(m2)) m.marginMedian = median3(m0, m1, m2);
  if (k === 3 && num(m0) && num(m1) && num(m2) && num(m3)) m.marginTrend = exact((m0 + m1) / 2 - (m2 + m3) / 2);
  else if (k === 2 && num(m0) && num(m2)) m.marginTrend = exact(m0 - m2);
  if (k === 3) {
    const acquired = ys.slice(0, 3).map(y => y.acquisitions);
    const increase = t.revenue - base.revenue;
    if (increase > 0 && acquired.every(num) && acquired.reduce((s, v) => s + (v as number), 0) >= 0.5 * increase)
      flags.push("Growth may be acquired: acquisition spending over three years was at least half the revenue increase.");
  }

  const g = m.growth, g1 = m.growth1y, dM = m.marginTrend, M = m.marginMedian;
  const span = k + "-year";
  if (g >= 20 && num(g1) && g1 >= 15)
    return result("labelled", "hyper-growth", "Revenue grew " + pct(g) + " a year over " + k + " years and " + pct(g1) + " in the latest year.", flags, m, ys, confidence());
  if (g <= -10 || (g <= -3 && ((num(dM) && dM <= -2) || (num(M) && M < 0)))) {
    const detail = g <= -10 ? "" : num(dM) && dM <= -2 ? " and the operating margin changed " + pts(dM) : " with a negative operating margin";
    return result("labelled", "decline", "Revenue changed " + pct(g) + " a year over " + k + " years" + detail + ".", flags, m, ys, confidence());
  }
  if (g >= 5 && num(dM) && dM >= 2 && num(m0) && m0 > 0)
    return result("labelled", "operating-leverage", "Revenue grew " + pct(g) + " a year while the operating margin changed " + pts(dM) + ".", flags, m, ys, confidence());
  if (g > -3 && g < 10 && num(M) && M >= 10 && num(m.fcfPositiveYears) && m.fcfPositiveYears >= 2 && num(m.cashReturn) && m.cashReturn >= 40)
    return result("labelled", "capital-return", "Revenue changed " + pct(g) + " a year, the operating margin is " + round1(M).toFixed(1) + "% and " + Math.round(m.cashReturn) + "% of operating cash flow went to dividends and buybacks.", flags, m, ys, confidence());

  const parts = ["revenue " + pct(g) + " a year (" + span + ")"];
  parts.push(num(M) ? "operating margin " + round1(M).toFixed(1) + "%" : "operating margin unavailable");
  parts.push(num(dM) ? "margin trend " + pts(dM) : "margin trend unavailable");
  parts.push(num(m.cashReturn) ? "cash returned " + Math.round(m.cashReturn) + "% of operating cash flow" : "cash returned unavailable");
  return result("unclear", null, "No phase rule matched: " + parts.join(", ") + ".", flags, m, ys, null);
}

export function classifyLifecycle(input: LifecycleInput): LifecycleResult {
  const now = classifyCore(input);
  if (input.years.length < 2 || now.status === "not-labelled") return { ...now, previous: null, movement: null };
  const before = classifyCore({ ...input, years: input.years.slice(1) });
  const previous = { status: before.status, phase: before.phase };
  let movement: LifecycleResult["movement"] = null;
  if (now.phase && before.phase) movement = now.phase === before.phase ? "same" : PHASE_ORDER.indexOf(now.phase) < PHASE_ORDER.indexOf(before.phase) ? "moved-back" : "moved";
  return { ...now, previous, movement };
}

/** A short line for pages: "Operating leverage · high confidence · moved from hyper growth". */
export function lifecycleSummary(r: Pick<LifecycleResult, "status" | "phase" | "confidence" | "movement" | "previous">): string {
  if (r.status === "not-labelled") return "Not labelled";
  if (r.status === "unclear" || !r.phase) return "Unclear";
  const moved = r.movement === "moved" || r.movement === "moved-back" ? " · " + (r.movement === "moved-back" ? "moved back from " : "moved from ") + PHASE_LABEL[r.previous!.phase!].toLowerCase() : "";
  return PHASE_LABEL[r.phase] + (r.confidence === "low" ? " · early read" : "") + moved;
}

// ---- Building years from a company's SEC facts (stock pages) ----

type History = Record<string, readonly SecFinancialFact[]>;
const ANNUAL = new Set(["10-K", "20-F", "40-F"]);
const dayMs = (v: string | null) => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const ms = Date.parse(v + "T00:00:00Z");
  return Number.isFinite(ms) ? ms : null;
};
/** Annual USD facts by period end, latest filing per period, filed and ended by `now`. */
function annualByEnd(history: History, metric: string, now: Date): Map<string, SecFinancialFact> {
  const out = new Map<string, SecFinancialFact>();
  for (const f of history[metric] ?? []) {
    const start = dayMs(f.start), end = dayMs(f.end), filed = dayMs(f.filed);
    if (f.unit !== "USD" || !Number.isFinite(f.value) || start === null || end === null || filed === null) continue;
    if (!ANNUAL.has(f.form.replace(/\/A$/, "")) || end > filed || filed > now.getTime()) continue;
    const days = (end - start) / DAY + 1;
    if (days < 330 || days > 400) continue;
    const prior = out.get(f.end);
    if (!prior || f.filed > prior.filed) out.set(f.end, f);
  }
  return out;
}

/** Up to five consecutive fiscal years (four for the label, one more for "moved from"),
 * newest first. The latest year must have ended within 500 days of `now`. */
export function lifecycleYearsFromHistory(history: History, now: Date): PhaseYear[] {
  const get = (metric: string) => annualByEnd(history, metric, now);
  const revenue = get("revenue"), operating = get("operatingIncome"), cash = get("operatingCashFlow"), capex = get("capitalExpenditures");
  const commonDiv = get("commonDividendsPaid"), allDiv = get("dividendsPaid"), buy = get("commonStockRepurchases"), acq = get("acquisitionCashPayments");
  const ever = (...metrics: string[]) => metrics.some(metric => (history[metric] ?? []).length > 0);
  const divEver = ever("commonDividendsPaid", "dividendsPaid"), buyEver = ever("commonStockRepurchases"), acqEver = ever("acquisitionCashPayments");
  const anchor = revenue.size ? revenue : operating.size ? operating : cash;
  const ends = [...anchor.keys()].sort().reverse();
  if (!ends.length) return [];
  const latest = dayMs(ends[0])!;
  if ((now.getTime() - latest) / DAY > 500) return [];
  const chain = [ends[0]];
  while (chain.length < 5) {
    const last = dayMs(chain[chain.length - 1])!;
    const next = ends.find(e => { const gap = (last - dayMs(e)!) / DAY; return gap >= 335 && gap <= 395; });
    if (!next) break;
    chain.push(next);
  }
  const value = (map: Map<string, SecFinancialFact>, end: string) => map.get(end)?.value ?? null;
  const optional = (end: string, reported: boolean, ...maps: Map<string, SecFinancialFact>[]) => {
    for (const map of maps) { const v = value(map, end); if (v !== null) return Math.abs(v); }
    return reported ? null : 0;
  };
  return chain.map(end => ({
    end, revenue: value(revenue, end), revenueTag: revenue.get(end)?.tag ?? null,
    operatingIncome: value(operating, end), operatingCashFlow: value(cash, end), capex: value(capex, end),
    dividends: optional(end, divEver, commonDiv, allDiv), buybacks: optional(end, buyEver, buy),
    acquisitions: optional(end, acqEver, acq),
  }));
}

// ---- Phase history (each past year as it looked when its annual report was filed) ----

/** SEC history metrics the lifecycle rules read. */
export const LIFECYCLE_METRICS: ReadonlySet<string> = new Set(["revenue", "operatingIncome", "operatingCashFlow", "capitalExpenditures", "commonDividendsPaid", "dividendsPaid", "commonStockRepurchases", "acquisitionCashPayments"]);
/** Days after a fiscal year end by which its annual report must be filed to count for that year. */
export const HISTORY_FILING_WINDOW_DAYS = 125;
export type LifecycleHistoryPoint = { end: string; asOf: string; status: LifecycleStatus; phase: LifecyclePhase | null; confidence: "high" | "low" | null; reason: string };

/** The phase for each of the last four fiscal years, oldest first. Each year uses only facts filed
 * within 125 days of its year end (`extract(asOf)` must drop anything filed later), so later
 * restatements and later years never leak into an earlier point. */
export function lifecyclePhaseHistory(extract: (asOf: Date) => History, current: History, identity: { sic?: string | null; entityType?: string | null } | null, now: Date): LifecycleHistoryPoint[] {
  const ends = lifecycleYearsFromHistory(current, now).slice(0, 4).map(y => y.end);
  return ends.map(end => {
    const asOfMs = Math.min(now.getTime(), dayMs(end)! + HISTORY_FILING_WINDOW_DAYS * DAY), asOf = new Date(asOfMs);
    const years = lifecycleYearsFromHistory(extract(asOf), asOf), day = asOf.toISOString().slice(0, 10);
    if (!years.length || years[0].end !== end)
      return { end, asOf: day, status: "unclear" as const, phase: null, confidence: null, reason: `No annual report for this year was filed within ${HISTORY_FILING_WINDOW_DAYS} days of the year end.` };
    const r = classifyLifecycle({ years, sic: identity?.sic ?? null, entityType: identity?.entityType ?? null });
    return { end, asOf: day, status: r.status, phase: r.phase, confidence: r.confidence, reason: r.reason };
  }).reverse();
}
