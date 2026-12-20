import type { SecFinancialFact } from "./types";

type History = Readonly<Record<string, readonly SecFinancialFact[]>>;
const DAY = 86_400_000;
const annualForms = new Set(["10-K", "20-F", "40-F"]);
const periodicForms = new Set([...annualForms, "10-Q"]);
const secSource = /^https:\/\/www\.sec\.gov\/(?:Archives\/edgar\/data\/\d{1,10}\/\d{18}\/|edgar\/browse\/\?CIK=\d{1,10})$/;
const baseForm = (f: SecFinancialFact) => f.form.replace(/\/A$/, "");
function day(value: string | null): number | null {
 if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
 const d = new Date(value);
 return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value ? +d : null;
}
function duration(f: SecFinancialFact) {
 const start = day(f.start), end = day(f.end);
 return start === null || end === null ? 0 : (end - start) / DAY + 1;
}
function recentUnambiguous(rows: readonly SecFinancialFact[]) {
 const first = rows[0];
 if (!first) return undefined;
 const peers = rows.filter(f => f.filed === first.filed);
 return peers.every(f => f.value === first.value && f.tag === first.tag && f.start === first.start) ? first : undefined;
}
function provenance(rows: readonly (SecFinancialFact | undefined)[]) {
 const facts = rows.filter((f): f is SecFinancialFact => f !== undefined);
 return { filed: facts.map(f => f.filed).sort().at(-1) ?? null, sources: [...new Set(facts.map(f => f.sourceUrl))] };
}
function finite(value: number) {
 return Number.isFinite(value) ? value : null;
}

/** Historical operating figures, not strategy inputs. Do not infer a zero or
 * combine mismatched periods, reporting currencies, or incomplete debt components. */
export function businessFundamentals(history: History, retrievedAt: string) {
 const cutoff = Number.isFinite(Date.parse(retrievedAt)) ? day(retrievedAt.slice(0, 10)) : null;
 const eligible = (metric: string) => (history[metric] ?? []).filter(f => {
  const end = day(f.end), filed = day(f.filed);
  return cutoff !== null && end !== null && filed !== null && end <= filed && filed <= cutoff &&
   f.unit === "USD" && f.taxonomy === "us-gaap" && Number.isFinite(f.value) && periodicForms.has(baseForm(f)) && secSource.test(f.sourceUrl);
 }).sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed));
 const annual = (metric: string) => eligible(metric).filter(f => annualForms.has(baseForm(f)) && duration(f) >= 330 && duration(f) <= 400);
 const rev = annual("revenue"), ocf = annual("operatingCashFlow"), capex = annual("capitalExpenditures");
 const annualEnd = [rev[0]?.end, ocf[0]?.end, capex[0]?.end].filter(Boolean).sort().at(-1) ?? null;
 const revenue = recentUnambiguous(rev.filter(f => f.end === annualEnd));
 const operating = recentUnambiguous(ocf.filter(f => f.end === annualEnd && (!revenue || f.start === revenue.start)));
 const spend = operating && recentUnambiguous(capex.filter(f => f.end === operating.end && f.start === operating.start));
 const previous = revenue && recentUnambiguous(rev.filter(f => day(f.end) === day(revenue.start)! - DAY));
 const growth = revenue && previous && revenue.value >= 0 && previous.value > 0 &&
  previous.tag === revenue.tag && Math.abs(duration(revenue) - duration(previous)) <= 21
  ? finite((revenue.value / previous.value - 1) * 100) : null;
 const free = operating && spend && spend.value >= 0 ? finite(operating.value - spend.value) : null;

 const instant = (metric: string) => eligible(metric).filter(f => f.start === null && f.value >= 0);
 const debt = instant("debt"), current = instant("debtCurrent"), noncurrent = instant("debtNoncurrent"), cash = instant("cashAndEquivalents");
 const balanceEnd = [debt[0]?.end, current[0]?.end, noncurrent[0]?.end, cash[0]?.end, instant("totalAssets")[0]?.end, instant("shortTermBorrowings")[0]?.end]
  .filter(Boolean).sort().at(-1) ?? null;
 const atBalance = (rows: SecFinancialFact[]) => recentUnambiguous(rows.filter(f => f.end === balanceEnd));
 const reported = atBalance(debt), short = atBalance(current), long = atBalance(noncurrent), cashBalance = atBalance(cash);
 const matches = short && long && short.filed === long.filed && short.accession === long.accession && (
  (short.tag === "LongTermDebtCurrent" && long.tag === "LongTermDebtNoncurrent") ||
  (short.tag === "LongTermDebtAndFinanceLeaseObligationsCurrent" && long.tag === "LongTermDebtAndFinanceLeaseObligationsNoncurrent")
 );
 const matchedAmount = matches && short && long ? finite(short.value + long.value) : null;
 const label = reported ? "Reported debt and lease obligations" : matchedAmount !== null
  ? short?.tag === "LongTermDebtCurrent" ? "Reported long-term debt" : "Reported long-term debt and lease obligations"
  : "Reported debt";
 return {
  revenue: { amount: revenue?.value ?? null, growth, end: annualEnd, comparisonEnd: growth === null ? null : previous?.end ?? null, ...provenance([revenue, growth === null ? undefined : previous]) },
  cash: { operating: operating?.value ?? null, free, end: annualEnd, ...provenance([operating, free === null ? undefined : spend]) },
  debt: { amount: reported?.value ?? matchedAmount, cash: cashBalance?.value ?? null, label, end: balanceEnd,
   ...provenance(reported ? [reported, cashBalance] : matchedAmount !== null ? [short, long, cashBalance] : [cashBalance]) },
 };
}
