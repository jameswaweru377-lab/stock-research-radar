import { easternInstant, eatTime } from "../lib/copilot/events";
import { marketSessionDate, marketSessionState, regularCloseTime } from "../lib/studio/market-session";
import styles from "./session-line.module.css";

const eat = (at: number) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);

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

/** Before hours, open and after hours as one colored strip, with a marker for now. */
export function SessionLine({ now }: { now: Date }) {
  const { state, now: position, ticks } = sessionLine(now);
  const names = ["Before hours", "Open", "After hours"];
  return <div className={styles.session} data-state={state}>
    <div className={styles.track} role="img" aria-label={`Before hours from ${ticks[0].label}, open ${ticks[1].label} to ${ticks[2].label}, after hours until ${ticks[3].label}, Nairobi time`}>
      {names.map((name, i) => <i key={name} style={{ flexGrow: ticks[i + 1].left - ticks[i].left }}/>)}
      {position !== null && <b style={{ left: position + "%" }} title={eatTime(now.toISOString())}/>}
    </div>
    <div className={styles.ticks} aria-hidden="true">{names.map((name, i) => <span key={name} style={{ flexGrow: ticks[i + 1].left - ticks[i].left }}>{ticks[i].label}<small>{name}</small></span>)}</div>
  </div>;
}
