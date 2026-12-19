"use client";
import { useEffect, useState } from "react";
import { reverseSplitWarning, type ReverseSplitWarning, type SplitEvent, type SplitHistory } from "../lib/market/split-history";

/** Split records for one symbol. Empty while loading or when the records are unavailable. */
type Reading = { splits: SplitEvent[]; warning: ReverseSplitWarning | null; status: SplitHistory["status"] | "loading" };
export function useSplitHistory(symbol: string): Reading {
  const [state, setState] = useState<Reading & { symbol: string }>({ symbol, splits: [], warning: null, status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/market/splits?symbol=" + encodeURIComponent(symbol), { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(r => r.json() as Promise<SplitHistory>)
      .then(data => {
        const splits = Array.isArray(data?.splits) ? data.splits.filter(s => s && typeof s.date === "string" && typeof s.label === "string" && (s.kind === "forward" || s.kind === "reverse")) : [];
        setState({ symbol, splits, warning: reverseSplitWarning(splits, new Date()), status: data?.status === "ok" || data?.status === "partial" ? data.status : "unavailable" });
      })
      .catch(() => { if (!controller.signal.aborted) setState({ symbol, splits: [], warning: null, status: "unavailable" }); });
    return () => controller.abort();
  }, [symbol]);
  return state.symbol === symbol ? state : { splits: [], warning: null, status: "loading" };
}
