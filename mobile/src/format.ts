import type {Bar, Range} from "./chart";
import type {Price} from "./price";

const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const digits = (value: number, places: number) => {
  const [whole = "", part] = value.toFixed(places).split(".");
  return whole.replace(/\B(?=(\d{3})+$)/g, ",") + (part ? "." + part : "");
};
export function money(value: number | null): string {
  return value === null || value <= 0 ? "Unavailable" : "$" + digits(value, value < 1 ? 4 : 2);
}
/** An amount in US cents, shown in dollars or, given a sourced rate, in shillings. */
export function cash(cents: number | null, kesPerUsd: number | null, signed = false): string {
  if (cents === null) return "Unavailable";
  const size = kesPerUsd === null ? "$" + digits(Math.abs(cents) / 100, 2) : "KES " + digits(Math.abs(cents) / 100 * kesPerUsd, 0);
  return (cents < 0 ? "−" : signed && cents > 0 ? "+" : "") + size;
}
export function shareCount(count: number): string {
  return count > 0 && count < 0.005 ? "<0.01" : digits(count, 2).replace(/\.?0+$/, "");
}
export function percent(value: number | null): string {
  if (value === null) return "Unavailable";
  const size = digits(Math.abs(value), 2);
  return (size === "0.00" ? "" : value > 0 ? "+" : "−") + size + "%";
}
export function bigMoney(value: number | null): string {
  if (value === null || value <= 0) return "Unavailable";
  for (const [size, word, places] of [[1e12, "trillion", 2], [1e9, "billion", 1], [1e6, "million", 1]] as const) if (value >= size) return `$${digits(value / size, places)} ${word}`;
  return "$" + digits(value, 0);
}
/** A plain calendar date (YYYY-MM-DD), never shifted by the phone's time zone. */
export function dateText(date: string, year = false): string {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return `${d} ${monthNames[m - 1]}${year ? " " + y : ""}`;
}
const clock = (at: Date) => String(at.getHours()).padStart(2, "0") + ":" + String(at.getMinutes()).padStart(2, "0");
/** A moment, in the phone's own time zone. */
export function momentText(iso: string, now: Date): string {
  const at = new Date(iso);
  return at.toDateString() === now.toDateString() ? clock(at) : `${at.getDate()} ${monthNames[at.getMonth()]}, ${clock(at)}`;
}
/** The session a day's move belongs to, as in "+1.2% on Tuesday". */
export function moveDay(closeDate: string | null, asOf: string | null, now: Date): string {
  if (closeDate) {
    const day = new Date(closeDate + "T00:00:00Z");
    return "on " + (now.valueOf() - day.valueOf() < 7 * 86_400_000 ? dayNames[day.getUTCDay()] : dateText(closeDate));
  }
  const at = asOf ? new Date(asOf) : now;
  return at.toDateString() === now.toDateString() ? "today" : `on ${at.getDate()} ${monthNames[at.getMonth()]}`;
}
export function priceTime(price: Price, now: Date): string | null {
  if (price.closeDate) {
    const day = new Date(price.closeDate + "T00:00:00Z");
    return now.valueOf() - day.valueOf() < 7 * 86_400_000 ? dayNames[day.getUTCDay()] + "’s close" : "close on " + dateText(price.closeDate);
  }
  return price.asOf ? momentText(price.asOf, now) : null;
}
/** Time left, to the minute: "2d 3h", "5h 20m" or "39m". */
export function duration(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000)), days = Math.floor(minutes / 1440), hours = Math.floor(minutes % 1440 / 60), rest = minutes % 60;
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${rest}m` : `${rest}m`;
}
export function commonLabel(labels: (string | null)[]): string | null {
  const counts = new Map<string, number>();
  for (const label of labels) if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
const words: Record<Range, [string, number]> = {"1D": ["Last session", 0], "1W": ["Past week", 0], "6M": ["Past 6 months", 180], "1Y": ["Past year", 360], "5Y": ["Past 5 years", 1820]};
export function rangeLabel(range: Range, bars: Bar[]): string {
  const [word, days] = words[range], first = bars[0], last = bars.at(-1);
  if (range === "1D" && first && last && first.timestamp.slice(0, 10) === last.timestamp.slice(0, 10)) return "Since open";
  return days && first && last && Date.parse(last.timestamp) - Date.parse(first.timestamp) < (days - 14) * 86_400_000 ? "Since " + dateText(first.timestamp, true) : word;
}
