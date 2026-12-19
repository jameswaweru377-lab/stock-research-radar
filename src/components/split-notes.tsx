"use client";
import type { ReverseSplitWarning, SplitEvent, SplitHistory } from "../lib/market/split-history";
import styles from "./split-notes.module.css";

const fullDate = new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
export const splitDate = (date: string) => fullDate.format(new Date(date + "T00:00:00Z"));

/** Warning chip for recent reverse splits. Tap or click opens the plain explanation. */
export function ReverseSplitBadge({ warning }: { warning: ReverseSplitWarning | null }) {
  if (!warning) return null;
  return <details className={styles.warning} data-reverse-split-warning={warning.count}>
    <summary><span className="studio-chip" data-tone="warning">{warning.label}</span></summary>
    <p>{warning.detail}</p>
  </details>;
}

/** "Past prices adjusted for splits." plus the split dates, newest first. */
export function SplitAdjustedNote({ splits, status, adjusted = true }: { splits: SplitEvent[]; status: SplitHistory["status"] | "loading"; adjusted?: boolean }) {
  const newest = [...splits].reverse(), shown = newest.slice(0, 6);
  return <span className={styles.note} data-split-note="">
    <span>{adjusted ? "Past prices adjusted for splits." : "Raw prices: not adjusted for splits, so the price jumps on each split date."}</span>
    {shown.length > 0 && <span> Splits: {shown.map((s, i) => <span key={s.date + s.label} data-kind={s.kind}>{i ? " · " : ""}{s.label} on {splitDate(s.date)}</span>)}{newest.length > shown.length ? " · and " + (newest.length - shown.length) + " older" : ""}.</span>}
    {status === "ok" && !splits.length && <span> No splits on record.</span>}
    {status === "partial" && <span> The split list may be incomplete.</span>}
  </span>;
}
