"use client";
import { useEffect, useMemo, useState } from "react";
import { studioRefreshDue, expireStudioRankings } from "../lib/studio/refresh-policy";
import { applyNewsMonitor } from "../lib/studio/news-monitor";
import { readStudioSnapshot } from "../lib/studio/workspace-evidence";
import type { StudioSnapshot } from "../lib/studio/types";
import { useNewsMonitor } from "./news-monitor";

export function useStudioEvidence() {
  const [result, setResult] = useState<{ snapshot: StudioSnapshot | null; state: "loading" | "ready" | "unavailable"; checkedAt: number }>({ snapshot: null, state: "loading", checkedAt: 0 });
  const monitor = useNewsMonitor();
  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    let lastAttempt = 0;
    async function refresh() {
      if (inFlight || controller.signal.aborted) return;
      inFlight = true;
      lastAttempt = Date.now();
      try {
        const response = await fetch("/api/studio", { signal: controller.signal, cache: "no-store" });
        const snapshot = response.ok ? readStudioSnapshot(await response.json()) : null;
        if (!controller.signal.aborted) setResult({ snapshot, state: snapshot ? "ready" : "unavailable", checkedAt: Date.now() });
      } catch {
        if (!controller.signal.aborted) setResult({ snapshot: null, state: "unavailable", checkedAt: Date.now() });
      } finally { inFlight = false; }
    }
    void refresh();
    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      setResult(previous => ({ ...previous, checkedAt: now }));
      if (studioRefreshDue(now,lastAttempt,true,inFlight)) void refresh();
    }, 60_000);
    const visible = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      setResult(previous => ({ ...previous, checkedAt: now }));
      if (studioRefreshDue(now,lastAttempt,true,inFlight)) void refresh();
    };
    document.addEventListener("visibilitychange", visible);
    return () => { controller.abort(); window.clearInterval(interval); document.removeEventListener("visibilitychange", visible); };
  }, []);
  const snapshot = useMemo(() => result.snapshot ? expireStudioRankings(applyNewsMonitor(result.snapshot, monitor.reading),result.checkedAt) : null, [result.snapshot, monitor.reading,result.checkedAt]);
  return { ...result, snapshot };
}
