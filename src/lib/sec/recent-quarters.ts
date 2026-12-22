/** Standalone quarters and the latest four quarters from reported SEC facts.
 * Companies do not file a separate fourth quarter: it is the full year less the
 * first three quarters of that year, all from reported figures. Nothing is estimated. */
import type { SecFinancialFact } from "./types";

type History = Readonly<Record<string, readonly SecFinancialFact[]>>;
export type QuarterValue = { start: string; end: string; value: number; derived: boolean; filed: string; sourceUrl: string };
export type FourQuarters = { value: number; start: string; end: string; derivedQuarters: number; filed: string; sources: string[] };

const DAY = 86_400_000;
const ms = (d: string) => Date.parse(d + "T00:00:00Z");
const days = (start: string, end: string) => (ms(end) - ms(start)) / DAY + 1;
const nextDay = (d: string) => new Date(ms(d) + DAY).toISOString().slice(0, 10);
const periodic = /^(10-K|10-Q|20-F|40-F)(\/A)?$/;
/** Fiscal calendars of 52 or 53 weeks leave a few days between periods. */
const follows = (prevEnd: string, start: string) => Math.abs(ms(start) - ms(prevEnd) - DAY) <= 7 * DAY;

/** Latest filing for each reported period of one metric, in one currency. */
function periods(rows: readonly SecFinancialFact[], unit: string) {
  const byPeriod = new Map<string, SecFinancialFact>();
  for (const f of rows) {
    if (f.unit !== unit || f.start === null || !Number.isFinite(f.value) || !periodic.test(f.form)) continue;
    const key = f.start + "|" + f.end, seen = byPeriod.get(key);
    if (!seen || f.filed > seen.filed) byPeriod.set(key, f);
  }
  return [...byPeriod.values()];
}

/** Reported three-month quarters, plus each fourth quarter worked out from its full year. Oldest first. */
export function standaloneQuarters(history: History, metric: string, unit = "USD"): QuarterValue[] {
  const rows = periods(history[metric] ?? [], unit);
  const quarters = new Map<string, QuarterValue>();
  for (const f of rows) {
    const d = days(f.start!, f.end);
    if (d >= 80 && d <= 100) {
      const seen = quarters.get(f.end);
      if (!seen || f.filed > seen.filed) quarters.set(f.end, { start: f.start!, end: f.end, value: f.value, derived: false, filed: f.filed, sourceUrl: f.sourceUrl });
    }
  }
  const reported = [...quarters.values()];
  for (const year of rows.filter(f => { const d = days(f.start!, f.end); return d >= 350 && d <= 380; })) {
    if (quarters.has(year.end)) continue;
    const inside = reported.filter(q => q.start >= year.start! && q.end < year.end).sort((a, b) => a.start.localeCompare(b.start));
    if (inside.length !== 3 || Math.abs(ms(inside[0].start) - ms(year.start!)) > 7 * DAY ||
        !follows(inside[0].end, inside[1].start) || !follows(inside[1].end, inside[2].start)) continue;
    const start = nextDay(inside[2].end), d = days(start, year.end);
    if (d < 80 || d > 100) continue;
    const value = year.value - inside.reduce((sum, q) => sum + q.value, 0);
    if (!Number.isFinite(value)) continue;
    quarters.set(year.end, { start, end: year.end, value, derived: true, filed: year.filed, sourceUrl: year.sourceUrl });
  }
  return [...quarters.values()].sort((a, b) => a.end.localeCompare(b.end));
}

/** Sum of the four latest back-to-back quarters ending at `end` (default: the latest quarter). */
export function fourQuarters(history: History, metric: string, end?: string, unit = "USD"): FourQuarters | null {
  const all = standaloneQuarters(history, metric, unit);
  const last = end === undefined ? all.length - 1 : all.findIndex(q => q.end === end);
  if (last < 3) return null;
  const four = all.slice(last - 3, last + 1);
  if (!four.every((q, i) => i === 0 || follows(four[i - 1].end, q.start))) return null;
  const span = days(four[0].start, four[3].end);
  if (span < 350 || span > 380) return null;
  const value = four.reduce((sum, q) => sum + q.value, 0);
  return Number.isFinite(value) ? {
    value, start: four[0].start, end: four[3].end, derivedQuarters: four.filter(q => q.derived).length,
    filed: four.map(q => q.filed).sort().at(-1)!, sources: [...new Set(four.map(q => q.sourceUrl))],
  } : null;
}

/** The four quarters ending about a year before `end`, for a like-for-like growth figure. */
export function fourQuartersYearEarlier(history: History, metric: string, end: string, unit = "USD"): FourQuarters | null {
  const target = ms(end) - 364 * DAY;
  const match = standaloneQuarters(history, metric, unit).find(q => Math.abs(ms(q.end) - target) <= 10 * DAY);
  return match ? fourQuarters(history, metric, match.end, unit) : null;
}
