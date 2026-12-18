/** Backfill-only gap fillers for SEC company facts. Live scoring never calls this.
 * Every added row copies its source row's own `filed` date (and form), so the as-of rule is unchanged:
 * a figure filed after a score date is still invisible to that date. */
import type { SecCompanyFactsPayload } from "../sec/types";

type Obs = { start?: string; end: string; val: number; accn?: string; fy?: number; fp?: string; form: string; filed: string; frame?: string };
type Facts = Record<string, Record<string, { units?: Record<string, Obs[]> }>>;
export type Derivation = "capex" | "revenueConflict" | "liabilities" | "shares" | "netIncome";
const key = (o: Obs) => [o.start ?? "", o.end, o.form, o.filed].join("|");
const instantKey = (o: Obs) => [o.end, o.form, o.filed].join("|");
const DAY = 86_400_000;
const span = (o: Obs) => o.start ? (Date.parse(o.end) - Date.parse(o.start)) / DAY : 0;

export function patchFacts(payload: SecCompanyFactsPayload): { payload: SecCompanyFactsPayload; derived: Derivation[] } {
  const facts = structuredClone(payload.facts ?? {}) as unknown as Facts;
  const derived = new Set<Derivation>();
  const get = (tax: string, tag: string, unit = "USD") => facts[tax]?.[tag]?.units?.[unit] ?? [];
  const set = (tax: string, tag: string, unit: string, rows: Obs[]) => { ((facts[tax] ??= {})[tag] ??= { units: {} }).units![unit] = rows; };

  // 1. Capital spending filed as "productive assets" (NVIDIA after 2020, Amazon) instead of property and equipment.
  const ppe = get("us-gaap", "PaymentsToAcquirePropertyPlantAndEquipment"), have = new Set(ppe.map(key));
  const added = get("us-gaap", "PaymentsToAcquireProductiveAssets").filter(o => !have.has(key(o)));
  if (added.length) { set("us-gaap", "PaymentsToAcquirePropertyPlantAndEquipment", "USD", [...ppe, ...added]); derived.add("capex"); }

  // 2. Two revenue tags with different values for one filing make the live reader drop the period (Walmart). Keep the first tag's value.
  const seen = new Map<string, number>();
  for (const tag of ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"]) {
    const rows = get("us-gaap", tag);
    if (!rows.length) continue;
    const kept = rows.filter(o => !seen.has(key(o)) || seen.get(key(o)) === o.val);
    if (kept.length !== rows.length) { set("us-gaap", tag, "USD", kept); derived.add("revenueConflict"); }
    for (const o of kept) seen.set(key(o), o.val);
  }

  // 3. No "total liabilities" line (AMD, Amazon, Walmart): liabilities and equity less equity, from the same filing.
  const liabilities = get("us-gaap", "Liabilities"), haveL = new Set(liabilities.map(instantKey)), addedL: Obs[] = [];
  const equity = new Map<string, number>();
  for (const tag of ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"])
    for (const o of get("us-gaap", tag)) equity.set(instantKey(o), o.val);
  for (const o of get("us-gaap", "LiabilitiesAndStockholdersEquity")) {
    const e = equity.get(instantKey(o));
    if (o.start || haveL.has(instantKey(o)) || e === undefined || o.val - e < 0) continue; // negative equity (Oracle 2022) makes liabilities exceed liabilities-and-equity
    addedL.push({ end: o.end, val: o.val - e, accn: o.accn, fy: o.fy, fp: o.fp, form: o.form, filed: o.filed });
    haveL.add(instantKey(o));
  }
  if (addedL.length) { set("us-gaap", "Liabilities", "USD", [...liabilities, ...addedL]); derived.add("liabilities"); }

  // 5. Net income filed only as total profit or loss in most years (Broadcom).
  const income = get("us-gaap", "NetIncomeLoss"), haveI = new Set(income.map(key));
  const addedI = get("us-gaap", "ProfitLoss").filter(o => !haveI.has(key(o)));
  if (addedI.length) { set("us-gaap", "NetIncomeLoss", "USD", [...income, ...addedI]); derived.add("netIncome"); }

  // 4. Companies with several share classes (Meta) report no share total anywhere. Only then use that filing's
  // weighted diluted shares, the shortest period only, as the share count. Only the P/E gate reads it, and the
  // peer-valued score replaces that P/E, so it cannot move a score.
  const cover = get("dei", "EntityCommonStockSharesOutstanding", "shares"), haveS = new Set(cover.map(instantKey));
  const shortest = new Map<string, Obs>();
  for (const o of get("us-gaap", "WeightedAverageNumberOfDilutedSharesOutstanding", "shares")) {
    const k = instantKey(o), best = shortest.get(k);
    if (o.start && o.val > 0 && (!best || span(o) < span(best))) shortest.set(k, o);
  }
  const addedS = (cover.length || get("us-gaap", "CommonStockSharesOutstanding", "shares").length ? [] : [...shortest.values()]).filter(o => !haveS.has(instantKey(o))).map(o => ({ end: o.end, val: o.val, accn: o.accn, form: o.form, filed: o.filed }));
  if (addedS.length) { set("dei", "EntityCommonStockSharesOutstanding", "shares", [...cover, ...addedS]); derived.add("shares"); }

  return { payload: { ...payload, facts } as unknown as SecCompanyFactsPayload, derived: [...derived] };
}
