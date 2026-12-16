import { easternInstant, eatTime } from "../lib/copilot/events";
import { marketSessionDate, marketSessionState, regularCloseTime } from "../lib/studio/market-session";
import styles from "./session-line.module.css";

const eat = (at: number) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);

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

export function SessionLine({ now }: { now: Date }) {
  const { state, text, now: position, ticks } = sessionLine(now);
  return <div className={styles.session} data-state={state}>
    <p><strong>{text}</strong><span>Nairobi time</span></p>
    <div className={styles.track} role="img" aria-label={`Pre-market from ${ticks[0].label}, regular session ${ticks[1].label} to ${ticks[2].label}, after-hours until ${ticks[3].label}, Nairobi time`}>
      <i className={styles.regular} style={{ left: ticks[1].left + "%", width: ticks[2].left - ticks[1].left + "%" }}/>
      {position !== null && <b className={styles.now} style={{ left: position + "%" }} title={eatTime(now.toISOString())}/>}
    </div>
    <div className={styles.ticks} aria-hidden="true">{ticks.map((tick, i) => <span key={i} style={{ left: tick.left + "%" }}>{tick.label}</span>)}</div>
  </div>;
}
