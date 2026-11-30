import type { PerformanceEvidence, ReturnPeriod, LongReturnPeriod } from "./types";

type ShortlistPeriod = ReturnPeriod | LongReturnPeriod | "3d" | "5d";
const periods: readonly { key: ShortlistPeriod; label: string; name: string }[] = [
  { key: "1d", label: "Last session", name: "Latest completed trading session (1D)" },
  { key: "3d", label: "3D", name: "3 calendar days" },
  { key: "5d", label: "5D", name: "5 calendar days" },
  { key: "1w", label: "1W", name: "1 week" },
  { key: "1m", label: "1M", name: "1 month" },
  { key: "3m", label: "3M", name: "3 months" },
  { key: "6m", label: "6M", name: "6 months" },
  { key: "1y", label: "1Y", name: "1 year" },
  { key: "2y", label: "2Y", name: "2 years" },
  { key: "3y", label: "3Y", name: "3 years" },
  { key: "5y", label: "5Y", name: "5 years" },
];
const DAY = 86_400_000;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const validDate = (value: unknown): value is string => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
const validPrice = (value: unknown): value is number => finite(value) && value > 0;

/** Use a real split-adjusted close on or before the target, never a future or interpolated value. */
function shortReturn(evidence: PerformanceEvidence, days: number) {
  const { points, asOf, latestClose } = evidence;
  if (!validDate(asOf) || !validPrice(latestClose) || points.length < 2) return null;
  let previous = "";
  for (const point of points) {
    if (!validDate(point.date) || point.date <= previous || point.date > asOf || !validPrice(point.close)) return null;
    previous = point.date;
  }
  if (points.at(-1)?.date !== asOf || points.at(-1)?.close !== latestClose) return null;
  const target = Date.parse(asOf) - days * DAY;
  // Allow weekends and exchange holidays, but reject a distant or missing baseline.
  const baseline = points.findLast(point => Date.parse(point.date) <= target && target - Date.parse(point.date) <= 4 * DAY);
  if (!baseline) return null;
  const percent = (latestClose / baseline.close - 1) * 100;
  return finite(percent) ? { percent, from: baseline.date, to: asOf } : null;
}

/** Shortlist-only display metrics; no extra provider requests or changes to ranking. */
export function shortlistReturns(evidence: PerformanceEvidence) {
  const supported = ["ok", "partial", "stale"].includes(evidence.status) &&
    validDate(evidence.asOf) && validPrice(evidence.latestClose) && evidence.adjustmentMethod === "split" && !!evidence.source;
  return periods.map(({ key, label, name }) => {
    let value: number | null = null;
    let dates = evidence.asOf ? "Close " + evidence.asOf : "";
    if (supported) {
      if (key === "3d" || key === "5d") {
        const observation = shortReturn(evidence, key === "3d" ? 3 : 5);
        if (observation) { value = observation.percent; dates = observation.from + " to " + observation.to; }
      } else if (key === "2y" || key === "3y" || key === "5y") {
        const observation = evidence.longReturns?.[key];
        if (observation && finite(observation.percent) && validDate(observation.from) && validDate(observation.to) && observation.from < observation.to) {
          value = observation.percent;
          dates = observation.from + " to " + observation.to;
        }
      } else {
        const result = evidence.returns[key];
        if (finite(result)) value = result;
      }
    }
    const title = value === null ? name + " · Comparable price history unavailable" :
      [name, evidence.source, dates, "Split-adjusted price return, excludes dividends", evidence.status === "stale" ? "Stale" : ""].filter(Boolean).join(" · ");
    return { key, label, value, title };
  });
}

/** Discrete readable tile areas: larger absolute daily moves get more grid cells. */
export function sizeInvestmentTiles<T extends { change: number | null }>(tiles: readonly T[]) {
  const magnitude = (tile: T) => finite(tile.change) ? Math.abs(tile.change) : 0;
  const max = Math.max(0, ...tiles.map(magnitude));
  return [...tiles].sort((a, b) => magnitude(b) - magnitude(a)).map(tile => {
    const ratio = max > 0 ? magnitude(tile) / max : 0;
    const size = ratio >= .65 ? "large" : ratio >= .25 ? "medium" : "small";
    return { tile, size };
  });
}
