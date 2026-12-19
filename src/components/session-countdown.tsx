"use client";
import { useEffect, useState } from "react";
import { countdownText, eat, nextPhase, sessionLine } from "./session-line";
import styles from "./session-line.module.css";

const trading: Record<string, string[]> = { regular: ["Market open", "Regular trading"], "pre-market": ["Before hours", "Extended-hours trading"], "after-hours": ["After hours", "Extended-hours trading"], overnight: ["Overnight", "Overnight session"], closed: ["Market closed", "No trading right now"] };
const hint: Record<string, string> = { "pre-market": "Before hours, early buy and sell, starts", regular: "Regular trading starts", "after-hours": "After hours, extended buy and sell, starts", overnight: "Overnight session starts", closed: "Extended hours end" };

function useTick(now: Date) {
  const [clock, setClock] = useState(now);
  useEffect(() => { const timer = window.setInterval(() => setClock(new Date()), 1000); return () => window.clearInterval(timer); }, []);
  return { state: sessionLine(clock).state, next: nextPhase(clock) };
}

/** Round dot, phase name and whether trading is possible. */
export function SessionChip({ now }: { now: Date }) {
  const { state } = useTick(now), [name, note] = trading[state];
  return <p className={styles.chipRow} data-state={state}><span className={styles.chip}><i aria-hidden="true"/>{name}</span><span>{note}</span></p>;
}

/** Big ticking countdown to the next change of session. */
export function SessionTimer({ now }: { now: Date }) {
  const { next } = useTick(now);
  return next ? <p className={styles.timer}><b>{countdownText(next.seconds)}</b><span>until {next.label.charAt(0).toLowerCase() + next.label.slice(1)}</span></p> : null;
}

/** When the next session starts, in Nairobi time. */
export function SessionHint({ now }: { now: Date }) {
  const { next } = useTick(now);
  return next ? <p className={styles.hint}>{hint[next.state]} at {eat(next.at)} Nairobi time.</p> : null;
}
