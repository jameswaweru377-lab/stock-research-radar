import { easternInstant } from "./eastern-instant";
import { marketSessionDate, marketSessionState, regularCloseTime } from "./market-session";

export const eat = (at: number) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);

const cityHour = (now: Date, timeZone: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(now));
/** Daylight, roughly: six in the morning to half past six in the evening is close enough for a drawing. */
export const isDay = (now: Date, timeZone: string) => { const hour = cityHour(now, timeZone); return hour >= 6 && hour < 18; };

/** The New York trading day drawn on Nairobi time. */
export function sessionLine(now: Date) {
  const date = marketSessionDate(now) ?? now.toISOString().slice(0, 10);
  const [start, open, close, end] = ["04:00", "09:30", regularCloseTime(date), "20:00"].map(time => Date.parse(easternInstant(date, time)));
  const state = marketSessionState(now);
  const at = (value: number) => (value - start) / (end - start) * 100;
  const live = state === "pre-market" || state === "regular" || state === "after-hours";
  const text = state === "regular" ? `New York is open until ${eat(close)}`
    : state === "pre-market" ? `New York opens at ${eat(open)}`
    : state === "after-hours" ? `New York closed at ${eat(close)}, after-hours until ${eat(end)}`
    : state === "overnight" ? "New York is closed, overnight session" : "New York is closed";
  return { state, text, now: live ? at(now.valueOf()) : null, ticks: [start, open, close, end].map(value => ({ left: at(value), label: eat(value) })) };
}

const nyParts = (at: number) => Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at).map(part => [part.type, part.value]));
const nextLabel: Record<string, string> = { "pre-market": "Before hours begin", regular: "New York opens", "after-hours": "After hours begin", overnight: "Overnight session begins", closed: "New York closes for the night" };

/** The next change of session (weekends and holidays included) and when it happens. Null if none within ten days. */
export function nextPhase(now: Date) {
  const current = marketSessionState(now), t = now.valueOf();
  const base = nyParts(t);
  for (let d = 0; d <= 10; d++) {
    const day = new Date(Date.UTC(+base.year, +base.month - 1, +base.day + d, 12)).toISOString().slice(0, 10);
    for (const time of ["04:00", "09:30", regularCloseTime(day), "20:00"]) {
      const at = Date.parse(easternInstant(day, time));
      const state = marketSessionState(new Date(at));
      // Overnight and closed only count as a change when after hours end; otherwise the next real session is what matters.
      if (at > t && state !== current && (state !== "overnight" && state !== "closed" || current === "after-hours")) { return { state, at, label: nextLabel[state], seconds: Math.ceil((at - t) / 1000) }; }
    }
  }
  return null;
}
