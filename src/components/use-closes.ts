"use client";
import { useEffect, useState } from "react";

const saved = new Map<string, number[]>();
const marketDay = () => new Date().toISOString().slice(0, 13);
/** About three months of daily closes per stock, fetched two at a time and kept for the visit. Missing history stays missing. */
export function useCloses(symbols: readonly string[]) {
  const key = [...new Set(symbols)].filter(symbol => /^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)).slice(0, 30).join(",");
  const [, redraw] = useState(0);
  useEffect(() => {
    const controller = new AbortController(), hour = marketDay();
    const queue = key ? key.split(",").filter(symbol => !saved.has(symbol + hour)) : [];
    async function work() {
      for (let symbol = queue.shift(); symbol; symbol = queue.shift()) {
        try {
          const response = await fetch("/api/market/overview-history?" + new URLSearchParams({ symbol, kind: "daily", days: "64" }), { signal: controller.signal, cache: "no-store" });
          const data = response.ok ? await response.json() as { status?: string; bars?: { close: number }[] } : null;
          const closes = data?.status === "ok" ? (data.bars ?? []).map(bar => bar.close).filter(close => Number.isFinite(close) && close > 0) : [];
          if (controller.signal.aborted) return;
          if (closes.length > 1) { saved.set(symbol + hour, closes); redraw(n => n + 1); }
          else if (response.status === 401 || response.status === 403) return;
        } catch { if (controller.signal.aborted) return; }
      }
    }
    void work(); void work();
    return () => controller.abort();
  }, [key]);
  const hour = marketDay();
  return Object.fromEntries(key.split(",").flatMap(symbol => saved.has(symbol + hour) ? [[symbol, saved.get(symbol + hour)!]] : []));
}
