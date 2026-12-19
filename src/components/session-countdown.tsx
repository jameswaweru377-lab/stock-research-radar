"use client";
import { useEffect, useState } from "react";
import { countdownText, eat, nextPhase, sessionLine } from "./session-line";
import styles from "./session-line.module.css";

const trading: Record<string, string> = { regular: "Regular trading", "pre-market": "Extended-hours trading", "after-hours": "Extended-hours trading", overnight: "Overnight session", closed: "Market closed" };

/** A ticking line under the session strip: what is happening now and how long until the next change. */
export function SessionCountdown({ now }: { now: Date }) {
  const [clock, setClock] = useState(now);
  useEffect(() => { const timer = window.setInterval(() => setClock(new Date()), 1000); return () => window.clearInterval(timer); }, []);
  const { state } = sessionLine(clock), next = nextPhase(clock);
  const hint: Record<string, string> = { "pre-market": "Before hours, early buy and sell, starts", regular: "Regular trading starts", "after-hours": "After hours, extended buy and sell, starts", overnight: "Overnight session starts", closed: "Extended hours end" };
  return <><p className={styles.countdown} data-state={state} aria-live="off">
    <span className={styles.chip}>{trading[state]}</span>
    {next && <span><b>{countdownText(next.seconds)}</b> until {next.label.charAt(0).toLowerCase() + next.label.slice(1)}</span>}
  </p>{next && <p className={styles.hint}>{hint[next.state]} at {eat(next.at)} Nairobi time.</p>}</>;
}
