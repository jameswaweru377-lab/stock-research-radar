import { eatTime } from "../lib/copilot/events";
import { sessionLine } from "../lib/studio/session-line";
import styles from "./session-line.module.css";

export { eat, isDay, nextPhase, sessionLine } from "../lib/studio/session-line";

/** Before hours, open and after hours as one colored strip, with a marker for now. */
export function SessionLine({ now }: { now: Date }) {
  const { state, now: position, ticks } = sessionLine(now);
  const names = ["Before hours", "Open", "After hours"];
  return <div className={styles.session} data-state={state}>
    <div className={styles.track} role="img" aria-label={`Before hours from ${ticks[0].label}, open ${ticks[1].label} to ${ticks[2].label}, after hours until ${ticks[3].label}, Nairobi time`}>
      {names.map((name, i) => <i key={name} style={{ flexGrow: ticks[i + 1].left - ticks[i].left }}/>)}
      <b data-idle={position === null || undefined} style={{ left: (position ?? 0) + "%" }} title={eatTime(now.toISOString())}/>
    </div>
    <div className={styles.ticks} aria-hidden="true">{names.map((name, i) => <span key={name} style={{ flexGrow: ticks[i + 1].left - ticks[i].left }}>{ticks[i].label}<small>{name}</small></span>)}</div>
  </div>;
}

export function countdownText(seconds: number) {
  const d = Math.floor(seconds / 86400), h = Math.floor(seconds % 86400 / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60;
  return d ? `${d}d ${h}h ${m}m` : `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}
