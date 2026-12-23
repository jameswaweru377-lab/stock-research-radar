import {eat, nextPhase, sessionLine} from "@radar/studio/session-line";
import {duration} from "./format";

const headlines = {regular: "New York is open", "pre-market": "New York is waking up", "after-hours": "New York is winding down", overnight: "New York is asleep", closed: "New York is asleep"};

/** The top of Today: what New York is doing, what comes next, and its day drawn in Nairobi time. */
export function marketClock(now: Date) {
  const {state, now: position, ticks} = sessionLine(now), next = nextPhase(now);
  const left = next && duration(next.at - now.valueOf());
  return {
    state, open: state === "regular", nairobi: eat(now.valueOf()), headline: headlines[state],
    // Weekends and holidays count down to the next session that really happens.
    detail: !next ? "" : state === "regular" ? "Closes in " + left : `${next.label} in ${left}`,
    position, parts: ["Before", "Open", "After"].map((name, i) => ({name, from: ticks[i]!.label, width: ticks[i + 1]!.left - ticks[i]!.left})), until: ticks[3]!.label,
  };
}
