"use client";

import { useEffect, useState } from "react";
import type { ClosePoint, PerformanceEvidence } from "@/lib/studio/types";
import { usd, percent } from "@/lib/data/format";
import styles from "./stock-performance.module.css";

const periods = [["1d", "1 session"], ["1w", "1 week"], ["1m", "1 month"], ["3m", "3 months"], ["6m", "6 months"], ["1y", "1 year"]] as const;
const ranges = [1, 3, 6, 12] as const;
type Range = (typeof ranges)[number];

function cutoff(day: string, months: number): string {
  const date = new Date(day + "T00:00:00Z");
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), last));
  return target.toISOString().slice(0, 10);
}

function HistoryChart({ points, months, symbol }: { points: ClosePoint[]; months: Range; symbol: string }) {
  const data = points.filter(point => point.date >= cutoff(points[points.length - 1].date, months));
  if (data.length < 2) return <p className={styles.empty} role="status">Not enough verified closes for this chart period.</p>;
  const W = 730, H = 250, left = 64, right = W - 16, top = 14, bottom = H - 30;
  const closes = data.map(p => p.close);
  const min = Math.min(...closes), max = Math.max(...closes);
  const padding = Math.max((max - min) * .08, min * .025);
  const low = Math.max(0, min - padding), high = max + padding;
  const startDay = Date.parse(data[0].date), endDay = Date.parse(data[data.length - 1].date);
  const coordinates = data.map(point => [
    left + (Date.parse(point.date) - startDay) / (endDay - startDay) * (right - left),
    bottom - (point.close - low) / (high - low) * (bottom - top),
  ]);
  const line = coordinates.map(([x, y]) => x.toFixed(2) + "," + y.toFixed(2)).join(" ");
  const [lastX, lastY] = coordinates[coordinates.length - 1];
  return <figure className={styles.figure}>
    <svg viewBox={`0 0 ${W} ${H}`} className={styles.chart} role="img" aria-label={`${symbol} split-adjusted daily IEX closes from ${data[0].date} to ${data[data.length - 1].date}. Range ${usd(min)} to ${usd(max)}.`}>
      {[0, 1, 2, 3, 4].map(i => {
        const y = top + (bottom - top) * i / 4;
        return <g key={i}><line x1={left} x2={right} y1={y} y2={y} className={styles.gridLine} /><text x={left - 9} y={y + 4} textAnchor="end" className={styles.axisText}>{usd(high - (high - low) * i / 4)}</text></g>;
      })}
      <polygon points={`${left},${bottom} ${line} ${right},${bottom}`} className={styles.area} />
      <polyline points={line} className={styles.line} />
      <circle cx={lastX} cy={lastY} r={3.8} className={styles.dot} />
      <text x={left} y={H - 8} className={styles.axisText}>{data[0].date}</text>
      <text x={right} y={H - 8} textAnchor="end" className={styles.axisText}>{data[data.length - 1].date}</text>
    </svg>
    <figcaption className="muted text-xs">Daily IEX observations only. The chart connects the available closes and does not fill missing market dates.</figcaption>
  </figure>;
}

function fixedMetric(value: number | null | undefined, places = 2): string {
  return value == null || !Number.isFinite(value) ? "Unavailable" : value.toFixed(places);
}

function displayReturn(value: number | null): string {
  return value === null ? "Unavailable" : (value > 0 ? "+" : "") + percent(value);
}

export function StockPerformance({ symbol }: { symbol: string }) {
  const [evidence, setEvidence] = useState<PerformanceEvidence | null>(null);
  const [status, setStatus] = useState<"loading" | "done" | "error">("loading");
  const [months, setMonths] = useState<Range>(12);

  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    let lastAttempt = 0;
    const refresh = async () => {
      if (inFlight || controller.signal.aborted) return;
      inFlight = true;
      lastAttempt = Date.now();
      try {
        const response = await fetch("/api/market/performance?symbols=" + encodeURIComponent(symbol), { cache: "no-store", signal: controller.signal });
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

  const statusLabel = evidence?.status === "ok" ? "Complete observed history" : evidence?.status === "partial" ? "Partial history" : evidence?.status === "stale" ? "Stale history" : "Unavailable";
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
  return <>
    <section id="performance" className="panel space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-2xl font-semibold">Price and performance</h2><p className="muted text-sm">Completed daily observations, refreshed hourly while visible, not a real-time quote.</p></div>
        {status !== "loading" && <span className="badge" data-status={evidence?.status === "ok" ? "ok" : evidence?.status === "stale" ? "stale" : "unavailable"}>{statusLabel}</span>}
      </div>
      {status === "loading" ? <p className={styles.empty} role="status">Loading verified IEX closing prices…</p>
        : !evidence || evidence.latestClose === null ? <p className={styles.empty} role="status">{evidence?.reason ?? "Historical IEX prices could not be retrieved."} No estimated chart or returns are displayed.</p>
        : <>
          <div className={styles.headline}>
            <div><p className="muted text-xs">Latest eligible daily close · USD</p><p className="text-3xl font-semibold tabular-nums">{usd(evidence.latestClose)}</p></div>
            <div className="muted text-sm">US session: {evidence.asOf}<br />{evidence.retrievedAt && <>Retrieved {new Date(evidence.retrievedAt).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "short", timeStyle: "short" })} UTC</>}</div>
          </div>
          {evidence.reason && <p className={styles.notice} role="status">{evidence.reason}</p>}
          <div className={styles.ranges} role="group" aria-label="History chart period">
            {ranges.map(range => <button key={range} className="control" type="button" aria-pressed={months === range} onClick={() => setMonths(range)}>{range === 12 ? "1Y" : range + "M"}</button>)}
          </div>
          {evidence.points.length > 0 && <HistoryChart points={evidence.points} months={months} symbol={symbol} />}
          <dl className={styles.metrics}>
            {periods.map(([period, label]) => <div className={styles.metric} key={period}><dt className="muted text-xs">{label}</dt><dd className="font-semibold tabular-nums" data-direction={evidence.returns[period] == null ? undefined : evidence.returns[period]! > 0 ? "up" : evidence.returns[period]! < 0 ? "down" : undefined}>{displayReturn(evidence.returns[period])}</dd></div>)}
          </dl>
          <p className="muted text-xs">Source: {evidence.source}. Price returns compare qualifying closes at or before the period boundary, excluding dividends. Split-adjusted USD prices. IEX represents one exchange, not consolidated US trading.</p>
        </>}
    </section>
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
  </>;
}
