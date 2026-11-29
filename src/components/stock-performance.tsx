"use client";

import { useEffect, useState } from "react";
import type { PerformanceEvidence } from "@/lib/studio/types";
import { usd, percent } from "@/lib/data/format";
import styles from "./stock-performance.module.css";

function fixedMetric(value: number | null | undefined, places = 2): string {
  return value == null || !Number.isFinite(value) ? "Unavailable" : value.toFixed(places);
}

export function useStockPerformance(symbol: string) {
  const [evidence, setEvidence] = useState<PerformanceEvidence | null>(null);
  const [status, setStatus] = useState<"loading" | "done" | "error">("loading");

  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    let lastAttempt = 0;
    const refresh = async () => {
      if (inFlight || controller.signal.aborted) return;
      inFlight = true;
      lastAttempt = Date.now();
      try {
        const response = await fetch("/api/market/performance?symbols=" + encodeURIComponent(symbol) + "&chart=1", { cache: "no-store", signal: controller.signal });
        const payload = await response.json() as { performance?: Record<string, PerformanceEvidence> };
        if (!response.ok || payload.performance?.[symbol]?.symbol !== symbol) throw new Error("Unavailable");
        if (!controller.signal.aborted) {
          setEvidence(payload.performance[symbol]); setStatus("done");
        }
      } catch {
        if (!controller.signal.aborted) {
          setEvidence(current => current?.latestClose != null
            ? { ...current, status: "stale", reason: "History refresh failed; showing the last received observations." }
            : null);
          setStatus("error");
        }
      } finally { inFlight = false; }
    };
    void refresh();
    const hourly = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 3_600_000);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastAttempt >= 3_600_000) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      window.clearInterval(hourly);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [symbol]);

  return { evidence, status };
}

export type StockPerformanceReading = ReturnType<typeof useStockPerformance>;
export function StockTechnicals({ evidence, status }: StockPerformanceReading) {
  const technicals = evidence?.technicals;
  const technicalStatus = evidence?.status === "stale" || technicals?.status === "stale" ? "Stale observations"
    : technicals?.status === "ok" ? "Indicators assessed" : technicals?.status === "partial" ? "Partial indicators" : "Indicators unavailable";
  const technicalSource = technicals?.source ?? evidence?.source;
  const technicalDate = technicals?.asOf ?? evidence?.asOf;
  const trend = technicals?.trend === "uptrend" ? "Upward" : technicals?.trend === "downtrend" ? "Downward" : technicals?.trend === "mixed" ? "Mixed" : "Unavailable";
  const indicatorGroups: { title: string; indicators: { label: string; value: string; explanation: string }[] }[] = [
    { title: "Trend", indicators: [
      { label: "Historical trend", value: trend, explanation: "Upward if the close is above its 50-session average and that average is above its 200-session average; downward if both are reversed. Mixed otherwise." },
      { label: "20-session moving average", value: usd(evidence?.sma20 ?? null), explanation: "Average closing price over the last 20 observed sessions." },
      { label: "50-session moving average", value: usd(evidence?.sma50 ?? null), explanation: "Average closing price over the last 50 observed sessions." },
      { label: "200-session moving average", value: usd(evidence?.sma200 ?? null), explanation: "Longer-term average closing price over 200 observed sessions." },
    ] },
    { title: "Momentum", indicators: [
      { label: "RSI (14 sessions)", value: fixedMetric(technicals?.rsi14, 1), explanation: "Wilder's relative strength index on a 0–100 scale. Higher means gains dominated recent losses; lower means the reverse. It does not predict reversals." },
      { label: "MACD (12 / 26)", value: usd(technicals?.macdLine ?? null), explanation: "Difference between the 12-session and 26-session exponential moving averages, in USD. Positive indicates the shorter average is higher." },
      { label: "MACD signal (9)", value: usd(technicals?.macdSignal ?? null), explanation: "Nine-session exponential moving average of MACD, in USD." },
      { label: "MACD histogram", value: usd(technicals?.macdHistogram ?? null), explanation: "MACD minus its signal, both in USD. A positive value means MACD is above its signal." },
    ] },
    { title: "Volatility, historical trading range and volume", indicators: [
      { label: "ATR (14 sessions)", value: usd(technicals?.atr14 ?? null), explanation: "Wilder's average true range, in USD. It includes gaps from the prior close as well as the daily high-low range." },
      { label: "ATR as a percentage", value: percent(technicals?.atrPercent ?? null), explanation: "Average true range divided by the latest daily close, expressed as a percentage to compare variability." },
      { label: "20-session historical low", value: usd(technicals?.support20 ?? null), explanation: "Lowest intraday low in the latest 20 completed daily sessions. A historical support reference, not a guaranteed price floor." },
      { label: "20-session historical high", value: usd(technicals?.resistance20 ?? null), explanation: "Highest intraday high in the latest 20 completed daily sessions. A historical resistance reference, not a guaranteed ceiling." },
      { label: "Annualized volatility", value: percent(evidence?.volatility ?? null), explanation: "Estimated price variability using the latest 20 daily log returns. Annualized, not a forecast." },
      { label: "Relative IEX volume", value: technicals ? technicals.relativeVolume == null ? "Unavailable" : fixedMetric(technicals.relativeVolume) + "×" : evidence?.relativeVolume == null ? "Unavailable" : fixedMetric(evidence.relativeVolume) + "×", explanation: "Latest daily IEX volume compared with the mean of the previous 20 sessions. It excludes the latest volume from the baseline." },
    ] },
  ];
  return (
    <section id="technicals" className="panel space-y-4 p-5 sm:p-6">
      <div><h2 className="text-2xl font-semibold">Technical indicators</h2><p className="muted text-sm">Historical trend and price-variability measures, not buy or sell signals.</p></div>
      {status === "loading" ? <p className="muted text-sm" role="status">Loading eligible daily observations…</p> : <>
        <div className={styles.technicalMeta}>
          <span className="badge" data-status={technicalStatus === "Indicators assessed" ? "ok" : technicalStatus === "Stale observations" ? "stale" : "unavailable"}>{technicalStatus}</span>
          {technicalSource && <span className="muted text-xs">US session: {technicalDate ?? "Unavailable"} · {technicalSource} · Split-adjusted daily USD bars{technicals ? ` · ${technicals.observations} contiguous observations` : ""}</span>}
          {technicals?.retrievedAt && <span className="muted text-xs">Retrieved {new Date(technicals.retrievedAt).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "short", timeStyle: "short" })} UTC</span>}
        </div>
        {technicals?.reason && <p className={styles.notice} role="status">{technicals.reason}</p>}
        {evidence?.status === "stale" && technicals?.status !== "stale" && <p className={styles.notice} role="status">The last received indicator values are stale.</p>}
        {indicatorGroups.map(group => <div key={group.title} className={styles.technicalGroup}><h3 className="font-semibold">{group.title}</h3>
          <dl className={styles.indicators}>{group.indicators.map(indicator => <div className={styles.metric} key={indicator.label}><dt className="muted text-sm">{indicator.label}</dt><dd className="text-xl font-semibold tabular-nums">{indicator.value}</dd><dd className="muted text-xs">{indicator.explanation}</dd></div>)}</dl>
        </div>)}
        <p className="muted text-xs">Wilder smoothing and exponential moving averages start at the earliest available contiguous observation window; the first true range is high minus low. IEX history is a single-exchange sample, not consolidated market data. None of these measurements is a trade instruction or guaranteed future outcome.</p>
      </>}
    </section>
  );
}
