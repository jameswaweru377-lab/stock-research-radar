"use client";
import { useSyncExternalStore } from "react";
import { marketSessionState } from "@/lib/studio/market-session";
import { sessionLine } from "./session-line";

const subscribe = (notify: () => void) => { const id = window.setInterval(notify, 15000); return () => window.clearInterval(id); };
const clock = () => Math.floor(Date.now() / 15000) * 15000;
/** The page title with one line on whether New York is open, in Nairobi time. */
export function MarketsReferenceHeading({ initialTime, title = "Markets" }: { initialTime: number; title?: string }) {
  const now = new Date(useSyncExternalStore(subscribe, clock, () => initialTime));
  return <header className="d-between" style={{ alignItems: "center" }}><h1 className="d-h1">{title}</h1>
    <p className="d-status" data-open={marketSessionState(now) === "regular" || undefined}><i aria-hidden="true"/>{sessionLine(now).text}</p></header>;
}
