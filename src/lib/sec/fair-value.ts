import type { SecFinancialFact } from "./types";

/** A simple, disclosed discounted-cash-flow range built only from SEC reported annual facts.
 * It is a model estimate with stated assumptions, not a price target or advice.
 * Any missing input leaves the estimate unavailable instead of guessing. */
export type FairValueScenario = { label: "Bear" | "Base" | "Bull"; growth: number; discount: number; perShare: number };
export type FairValue =
  | { status: "ok"; scenarios: FairValueScenario[]; baseVsPrice: number | null; baseFcf: number; years: string[];
      growthBasis: string; terminalGrowth: number; netDebt: number; shares: number; asOf: string }
  | { status: "unavailable"; reason: string };

const DAY = 86400000;
const TERMINAL = 0.025, YEARS = 5;
const length = (f: SecFinancialFact) => f.start ? (Date.parse(f.end) - Date.parse(f.start)) / DAY : -1;
const usable = (f: SecFinancialFact, asOf: string) => f.end <= asOf && f.filed <= asOf && Number.isFinite(f.value);

/** One value per fiscal year end (the latest filing wins, so restatements apply), newest first. */
export function annualFacts(history: Record<string, SecFinancialFact[]>, metric: string, unit: string, asOf: string) {
  const byEnd = new Map<string, SecFinancialFact>();
  for (const f of history[metric] ?? []) {
    if (f.unit !== unit || !usable(f, asOf) || length(f) < 330 || length(f) > 380) continue;
    const prior = byEnd.get(f.end);
    if (!prior || f.filed > prior.filed) byEnd.set(f.end, f);
  }
  return [...byEnd.values()].sort((a, b) => b.end.localeCompare(a.end));
}
function latestInstant(history: Record<string, SecFinancialFact[]>, metric: string, asOf: string) {
  return (history[metric] ?? []).filter(f => f.unit === "USD" && usable(f, asOf)).sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed))[0];
}
export function discountedValue(fcf: number, growth: number, discount: number, terminal = TERMINAL) {
  let total = 0, flow = fcf;
  for (let year = 1; year <= YEARS; year++) { flow *= 1 + growth; total += flow / (1 + discount) ** year; }
  return total + flow * (1 + terminal) / (discount - terminal) / (1 + discount) ** YEARS;
}
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const round = (n: number) => Math.round(n * 100) / 100;

export function fairValue(history: Record<string, SecFinancialFact[]>, price: number | null, asOf: string): FairValue {
  const ocf = annualFacts(history, "operatingCashFlow", "USD", asOf), capex = annualFacts(history, "capitalExpenditures", "USD", asOf);
  const fcf = ocf.flatMap(o => { const c = capex.find(x => x.end === o.end); return c ? [{ end: o.end, value: o.value - c.value }] : []; }).slice(0, 3);
  if (fcf.length < 3) return { status: "unavailable", reason: "Fewer than three years of reported operating cash flow and capital spending." };
  if ((Date.parse(asOf) - Date.parse(fcf[0].end)) / DAY > 550) return { status: "unavailable", reason: "The latest reported annual cash flow is more than 18 months old." };
  const baseFcf = fcf.reduce((sum, y) => sum + y.value, 0) / fcf.length;
  if (baseFcf <= 0) return { status: "unavailable", reason: "Average free cash flow over the last three years is not positive, so a cash-flow value is not meaningful." };
  const shares = annualFacts(history, "weightedDilutedShares", "shares", asOf)[0];
  if (!shares || shares.value <= 0 || shares.end !== fcf[0].end) return { status: "unavailable", reason: "Diluted share count for the latest fiscal year is not reported." };
  const total = latestInstant(history, "debt", asOf), parts = ["debtCurrent", "debtNoncurrent"].map(m => latestInstant(history, m, asOf)).filter(Boolean) as SecFinancialFact[];
  const partEnd = parts[0]?.end, partsSum = parts.filter(p => p.end === partEnd).reduce((s, p) => s + p.value, 0);
  const debt = total && (!partEnd || total.end >= partEnd) ? total.value : parts.length ? partsSum : null;
  const cash = latestInstant(history, "cashAndEquivalents", asOf);
  if (debt === null || !cash) return { status: "unavailable", reason: "Reported debt or cash is missing, so the equity value cannot be separated from the business value." };
  const revenue = annualFacts(history, "revenue", "USD", asOf);
  const span = Math.min(3, revenue.length - 1), first = revenue[span], last = revenue[0];
  const cagr = span >= 2 && first.value > 0 && last.value > 0 ? (last.value / first.value) ** (1 / span) - 1 : null;
  const growth = cagr === null ? 0.03 : clamp(cagr, -0.03, 0.12);
  const growthBasis = cagr === null ? "Assumed 3% a year (revenue history too short)" : `Revenue grew ${round(cagr * 100)}% a year over ${span} years; the base case uses ${round(growth * 100)}%`;
  const netDebt = debt - cash.value;
  const scenarios: FairValueScenario[] = ([["Bear", growth - 0.04, 0.11], ["Base", growth, 0.10], ["Bull", Math.min(growth + 0.04, 0.18), 0.09]] as const)
    .map(([label, g, r]) => ({ label, growth: round(g * 100), discount: r * 100, perShare: round((discountedValue(baseFcf, g, r) - netDebt) / shares.value) }));
  if (scenarios[1].perShare <= 0) return { status: "unavailable", reason: "Net debt exceeds the modelled business value." };
  return { status: "ok", scenarios: scenarios.map(s => ({ ...s, perShare: Math.max(0, s.perShare) })),
    baseVsPrice: price && price > 0 ? round((scenarios[1].perShare / price - 1) * 100) : null,
    baseFcf: Math.round(baseFcf), years: fcf.map(y => y.end), growthBasis, terminalGrowth: TERMINAL * 100, netDebt: Math.round(netDebt), shares: shares.value, asOf: fcf[0].end };
}
