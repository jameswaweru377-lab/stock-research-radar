import { getPreset } from "./market-screener";

export const researchIdeas = [
  { key: "quarter-growth", label: "Sales and earnings rising", rule: "Latest reported quarter: sales up at least 15% from a year earlier, and profit up from a positive prior-year profit." },
  { key: "profitable-growth", label: "Growing and generating cash", rule: "Annual sales up at least 15%, with a profit and positive free cash flow." },
  { key: "value", label: "Low price relative to profit", rule: "Positive P/E of 15 or less and estimated company value of at least US$300 million. This is not a fair-value estimate." },
] as const;

export function researchIdea(key: string) {
  return researchIdeas.find(idea => idea.key === key);
}

export function researchIdeaHref(key: (typeof researchIdeas)[number]["key"]) {
  return "/market-analysis?" + new URLSearchParams({ mode: "history", list: key, view: getPreset(key).preferred ?? "overview" });
}

/** A session is a calendar date; only a separately identified source check may use a timestamp. */
export function calendarDay(value: string | null | undefined, sourceCheck = false): string | null {
  if (!value) return null;
  const isDay = /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (!isDay && (!sourceCheck || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value) || !Number.isFinite(Date.parse(value)))) return null;
  const day = value.slice(0, 10), date = new Date(day);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === day ? day : null;
}

export function secPeriod(value: string | null | undefined): string | null {
  const matched = /^CY(\d{4})(?:Q([1-4]))?$/.exec(value ?? "");
  return matched ? "SEC frame: " + (matched[2] ? "Q" + matched[2] + " " : "") + matched[1] : null;
}
