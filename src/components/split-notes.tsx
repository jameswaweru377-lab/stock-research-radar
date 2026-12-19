"use client";
import { useState } from "react";
import type { ReverseSplitWarning, SplitEvent, SplitHistory } from "../lib/market/split-history";
import styles from "./split-notes.module.css";
import { stockBarDate } from "../lib/market/stock-chart-session";

/** Trading day of a bar. Daily history stored at midnight UTC is already that day; read
 * as New York time it would fall on the evening before. */
export function barDay(timestamp: string): string | null {
  return /^\d{4}-\d{2}-\d{2}(T00:00(:00(\.0+)?)?Z)?$/.test(timestamp) ? timestamp.slice(0, 10) : stockBarDate(timestamp);
}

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

export type SplitMark = { split: SplitEvent; at: number; before: number | null; after: number | null };

/** Place each split on the bar of its ex-date, or on the weekly or monthly bar that contains it.
 * before/after are the real traded closes either side of the split, worked back from split-adjusted
 * closes (only when the chart has a bar on the ex-date and one just before it). */
export function placeSplits(splits: SplitEvent[], days: (string | null)[], closes: number[], adjusted = true): SplitMark[] {
  const factor = (day: string) => adjusted ? splits.filter(s => s.date > day).reduce((f, s) => f * s.newRate / s.oldRate, 1) : 1;
  return splits.flatMap(split => {
    let at = days.indexOf(split.date);
    const exact = at >= 0;
    if (at < 0) at = days.findIndex((d, i) => d !== null && d < split.date && i + 1 < days.length && days[i + 1] !== null && days[i + 1]! > split.date);
    if (at < 0) return [];
    const prev = exact && at > 0 ? days[at - 1] : null;
    const ok = (n: number | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
    const before = prev && prev < split.date && ok(closes[at - 1]) ? closes[at - 1] * factor(prev) : null;
    const after = exact && ok(closes[at]) ? closes[at] * factor(split.date) : null;
    return [{ split, at, before, after }];
  });
}

const DAY = 86_400_000;
export function splitAgo(date: string, today: string): string {
  const days = Math.round((Date.parse(today + "T00:00:00Z") - Date.parse(date + "T00:00:00Z")) / DAY);
  if (!Number.isFinite(days) || days < 0) return "";
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 31) return days + " days ago";
  const months = Math.floor(days / 30.44);
  if (months < 12) return months === 1 ? "1 month ago" : months + " months ago";
  const years = Math.floor(days / 365.25);
  return years === 1 ? "1 year ago" : years + " years ago";
}
const money = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 4 : 2 });
const shares = (n: number) => String(Number(n.toFixed(3)));
export function splitMeaning(split: SplitEvent): string {
  const from = shares(split.oldRate), to = shares(split.newRate);
  return split.kind === "forward"
    ? "Every " + (from === "1" ? "share" : from + " shares") + " became " + to + ", so the price dropped to match. Owners lost nothing."
    : "Every " + from + " shares became " + to + ", so the price rose to match. Companies usually do this after a long fall.";
}

/** Small "Split" tags over a chart. Tapping one opens a thought-cloud with the details. */
export function SplitTags({ marks, xOf, width, today, top = 0, height = 1 }: { marks: SplitMark[]; xOf: (at: number) => number; width: number; today: string; /** Top of the price area, in chart units. */ top?: number; height?: number }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!marks.length) return null;
  return <div className={styles.layer}>
    {marks.map(m => {
      const key = m.split.date + m.split.label, left = Math.max(0, Math.min(100, xOf(m.at) / Math.max(1, width) * 100)), isOpen = open === key, ago = splitAgo(m.split.date, today);
      return <div key={key} className={styles.anchor} style={{ left: left + "%", top: "calc(" + Math.max(0, Math.min(90, top / Math.max(1, height) * 100)) + "% + 4px)" }} data-side={left > 55 ? "left" : "right"}>
        <button type="button" className={styles.tag} data-kind={m.split.kind} data-split-tag={m.split.kind} aria-expanded={isOpen}
          aria-label={m.split.label + " on " + splitDate(m.split.date) + ". Show details"}
          onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); setOpen(isOpen ? null : key); }}>Split</button>
        {isOpen && <div className={styles.cloud} role="dialog" aria-label={m.split.label} data-kind={m.split.kind} onPointerDown={e => e.stopPropagation()}>
          <button type="button" className={styles.close} aria-label="Close" onClick={() => setOpen(null)}>×</button>
          <strong><span aria-hidden="true">💭</span> {m.split.label}</strong>
          <span className={styles.when}>{splitDate(m.split.date)}{ago ? " · " + ago : ""}</span>
          {m.before !== null && m.after !== null && <span className={styles.prices}>{money(m.before)} → {money(m.after)} a share</span>}
          <span>{splitMeaning(m.split)}</span>
          <i aria-hidden="true" className={styles.puffBig}/><i aria-hidden="true" className={styles.puffSmall}/>
        </div>}
      </div>;
    })}
  </div>;
}
