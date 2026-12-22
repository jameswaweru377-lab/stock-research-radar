/** Valuation measures that suit each lifecycle phase (docs/LIFECYCLE_PHASE_SPEC.md, "Yardsticks"),
 * from the company's SEC facts and a dated USD price. Research context, not a verdict on price.
 * A measure that cannot be computed is "unavailable" with its reason; it is never shown as zero. */
import type { LifecyclePhase, PhaseYear } from "./lifecycle-phase";
import type { SecFinancialFact } from "./types";
import { fourQuarters } from "./recent-quarters";

export type Yardstick = { id: string; label: string; value: number | null; unit: "multiple" | "percent" | "months"; note: string };
type History = Record<string, readonly SecFinancialFact[]>;
const DAY = 86_400_000;
const SHARE_MAX_AGE_DAYS = 180, BALANCE_MAX_AGE_DAYS = 500;
const ms = (v: string | null) => v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(v + "T00:00:00Z") : NaN;
const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** Latest instant fact for a metric, filed by `now`, within `maxAge` days, in `unit`. */
function latestInstant(history: History, metric: string, now: Date, unit: string, maxAge: number, tags?: readonly string[]) {
  return [...(history[metric] ?? [])].filter(f => f.start === null && f.unit === unit && Number.isFinite(f.value) && f.value > 0 &&
      ms(f.filed) <= now.getTime() && (now.getTime() - ms(f.end)) / DAY <= maxAge && (!tags || tags.includes(f.tag)))
    .sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed))[0] ?? null;
}
/** Annual USD fact ending on `end` (latest filing). */
function annualAt(history: History, metric: string, end: string) {
  return [...(history[metric] ?? [])].filter(f => f.end === end && f.unit === "USD" && f.start !== null &&
      (ms(f.end) - ms(f.start)) / DAY >= 329 && (ms(f.end) - ms(f.start)) / DAY <= 400 && /^(10-K|20-F|40-F)(\/A)?$/.test(f.form))
    .sort((a, b) => b.filed.localeCompare(a.filed))[0] ?? null;
}

export const PHASE_YARDSTICKS: Record<LifecyclePhase, readonly string[]> = {
  startup: ["runway", "ps"],
  "hyper-growth": ["ps", "growth"],
  "operating-leverage": ["pe", "poi"],
  "capital-return": ["pe", "fcfYield", "shareholderYield"],
  decline: ["fcfYield", "pb"],
};

/** `latest` is year t from lifecycleYearsFromHistory; `growth` is the phase's average yearly revenue growth over `growthYears` years. */
export function phaseYardsticks(phase: LifecyclePhase, latest: PhaseYear | null, growth: number | null, history: History, price: number | null, now = new Date(), growthYears: number | null = null): Yardstick[] {
  const shares = latestInstant(history, "sharesOutstanding", now, "shares", SHARE_MAX_AGE_DAYS, ["EntityCommonStockSharesOutstanding", "CommonStockSharesOutstanding"]);
  const cap = finite(price) && price > 0 && shares ? price * shares.value : null;
  const noCap = !finite(price) || price <= 0 ? "No dated share price." : "No common share count reported in the last 180 days.";
  const ratio = (base: number | null | undefined, what: string): [number | null, string] => {
    if (cap === null) return [null, noCap];
    if (!finite(base)) return [null, `No ${what} in the latest annual report.`];
    if (base <= 0) return [null, `Not meaningful: ${what} is zero or negative.`];
    return [cap / base, ""];
  };
  const yieldOf = (amount: number | null | undefined, what: string): [number | null, string] => {
    if (cap === null) return [null, noCap];
    if (!finite(amount)) return [null, `No ${what} in the latest annual report.`];
    return [amount / cap * 100, ""];
  };
  const fy = latest ? ` Fiscal year ended ${latest.end}.` : "";
  // The latest four quarters, when they end after the latest annual report (filed by `now`).
  const recent = (metric: string) => {
    const filed = { [metric]: (history[metric] ?? []).filter(f => ms(f.filed) <= now.getTime()) };
    const four = fourQuarters(filed, metric);
    return four && (!latest || four.end > latest.end) ? four : null;
  };
  const span = (four: { end: string } | null, what: string) => four ? `Market value over ${what} for the 4 quarters to ${four.end}.` : `Market value over annual ${what}.` + fy;
  const build = (id: string): Yardstick => {
    switch (id) {
      case "ps": { const four = recent("revenue"), [v, why] = ratio(four?.value ?? latest?.revenue, "revenue"); return { id, label: "Price to sales", value: v, unit: "multiple", note: why || span(four, "revenue") + (phase === "startup" ? " Early revenue makes this a rough guide." : "") }; }
      case "pe": { const four = recent("netIncome"), income = four?.value ?? (latest ? annualAt(history, "netIncome", latest.end)?.value ?? null : null); const [v, why] = ratio(income, "net income"); return { id, label: "Price to earnings", value: v, unit: "multiple", note: why || span(four, "net income") }; }
      case "poi": { const four = recent("operatingIncome"), [v, why] = ratio(four?.value ?? latest?.operatingIncome, "operating income"); return { id, label: "Price to operating income", value: v, unit: "multiple", note: why || span(four, "operating income") + " Debt and cash not included." }; }
      case "fcfYield": {
        const fcf = latest && finite(latest.operatingCashFlow) && finite(latest.capex) ? latest.operatingCashFlow - latest.capex : null;
        const [v, why] = yieldOf(fcf, "free cash flow"); return { id, label: "Free cash flow yield", value: v, unit: "percent", note: why || "Operating cash flow less capital spending, over market value." + fy };
      }
      case "shareholderYield": {
        const returned = latest && finite(latest.dividends) && finite(latest.buybacks) ? latest.dividends + latest.buybacks : null;
        const [v, why] = yieldOf(returned, "dividend and buyback total"); return { id, label: "Shareholder yield", value: v, unit: "percent", note: why || "Dividends plus buybacks over market value." + fy };
      }
      case "pb": { const equity = latestInstant(history, "stockholdersEquity", now, "USD", BALANCE_MAX_AGE_DAYS); const [v, why] = ratio(equity?.value ?? null, "shareholders' equity"); return { id, label: "Price to book", value: v, unit: "multiple", note: why || `Market value over shareholders' equity at ${equity!.end}.` }; }
      case "growth": return { id, label: "Revenue growth, yearly average", value: growth, unit: "percent", note: growth === null ? "Needs three or more annual reports." : `Average yearly growth over the last ${growthYears ?? "few"} fiscal years${latest ? ", to " + latest.end : ""}.` };
      case "runway": {
        const cash = latestInstant(history, "cashAndEquivalents", now, "USD", BALANCE_MAX_AGE_DAYS);
        const burn = latest && finite(latest.operatingCashFlow) ? -latest.operatingCashFlow : null;
        const value = cash && finite(burn) && burn > 0 ? cash.value / (burn / 12) : null;
        return { id, label: "Cash runway", value, unit: "months", note: value !== null ? `Cash at ${cash!.end} over the latest year's operating cash burn; a history-based estimate, not a forecast.` : !cash ? "No recent cash balance reported." : "Operating cash flow is not negative, so there is no burn to measure." };
      }
    }
    return { id, label: id, value: null, unit: "multiple", note: "Unavailable." };
  };
  return PHASE_YARDSTICKS[phase].map(build);
}
