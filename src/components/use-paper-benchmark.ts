"use client";
import {useEffect,useState} from "react";

/** S&P 500 fund (SPY) return from the last close before the record began to its latest close. Null when that close is not in the last year of data. */
export function useBenchmarkReturn(startedAt: string | null) {
  const [reading, setReading] = useState<{ startedAt: string; value: number } | null>(null);
  useEffect(() => {
    if (!startedAt) return;
    const controller = new AbortController();
    void fetch("/api/market/overview-history?symbol=SPY&kind=daily&days=260", { cache: "no-store", signal: controller.signal }).then(response => response.ok ? response.json() : null).then((data: { status?: string; bars?: { timestamp: string; close: number }[] } | null) => {
      const bars = data?.status === "ok" ? data.bars ?? [] : [], before = bars.filter(bar => bar.timestamp.slice(0, 10) < startedAt.slice(0, 10)).at(-1), last = bars.at(-1);
      if (before && last && before.close > 0 && Number.isFinite(last.close) && !controller.signal.aborted) setReading({ startedAt, value: last.close / before.close - 1 });
    }).catch(() => {});
    return () => controller.abort();
  }, [startedAt]);
  return reading?.startedAt === startedAt ? reading.value : null;
}
