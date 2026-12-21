"use client";
import {useState,useId} from "react";
import Link from "next/link";
import {useCurrency} from "./currency";
import {MarketTiming} from "./market-today";
import {MultiYearReturns} from "./multi-year-returns";
import {dayLabel,pct,tone} from "./studio-dashboard-ui";
import type {ClosePoint,MarketResearch,PerformanceEvidence} from "../lib/studio/types";
import type {MarketListing} from "../lib/market/listing-browser";
import {chartPeriods,chartSeries,selectChartPeriod,chartReturn,type StockChartPeriod} from "../lib/studio/stock-chart";
import styles from "./studio-dashboard.module.css";
import layout from "./overview-layout.module.css";


const axisNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const month = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", timeZone: "UTC" });
/** Accepts strictly chronological, positive recorded closes; creates no synthetic chart points. */
export function chartGeometry(points: ClosePoint[], width: number, height: number) {
  if (points.length < 2 || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  let previous = Number.NEGATIVE_INFINITY;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const point of points) {
    const value = Date.parse(point.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(point.date) || !Number.isFinite(value) || new Date(value).toISOString().slice(0, 10) !== point.date || value <= previous || !Number.isFinite(point.close) || point.close <= 0) return null;
    previous = value;
    min = Math.min(min, point.close); max = Math.max(max, point.close);
  }
  const start = Date.parse(points[0].date), end = Date.parse(points[points.length - 1].date);
  const pad = Math.max((max - min) * .075, max * .002);
  const top = max + pad, bottom = Math.max(0, min - pad);
  const x = (value: string) => ((Date.parse(value) - start) / (end - start) * width);
  const y = (value: number) => ((top - value) / (top - bottom) * height);
  const pathPoints = points.map((point, index) => `${index === 0 ? "M" : "L"}${x(point.date).toFixed(2)},${y(point.close).toFixed(2)}`);
  const line = pathPoints.join(" ");
  return { line, area: `${line} L${width},${height} L0,${height} Z`, min, max, top, bottom, start, end, lastX: width, lastY: y(points[points.length - 1].close), x, y };
}

function PerformanceChart({ evidence, spark = false }: { evidence: PerformanceEvidence; spark?: boolean }) {
  const { format: formatMoney } = useCurrency();
  const price = (value: number | null) => value === null ? "—" : formatMoney(value);
  const {currency,rate} = useCurrency();
  const id = useId();
  const chart = evidence.status === "unavailable" ? null : chartGeometry(evidence.points, spark ? 120 : 620, spark ? 44 : 156);
  if (!chart) return <div className={spark ? styles.sparkEmpty : styles.chartEmpty} role="status"><span>{spark ? "Chart unavailable" : "No validated historical chart available"}</span></div>;
  const first = evidence.points[0], last = evidence.points[evidence.points.length - 1];
  const caption = `${evidence.symbol} split-adjusted daily closing price chart, ${dayLabel(first.date)} to ${dayLabel(last.date)}, ${currency} (current FX for display). First close ${price(first.close)}, last close ${price(last.close)}.`;
  const lineTone = evidence.status === "stale" ? "muted" : last.close < first.close ? "negative" : last.close > first.close ? "positive" : "muted";
  if (spark) return <svg className={styles.spark} data-tone={lineTone} viewBox="0 0 120 46" preserveAspectRatio="none" role="img" aria-label={caption}><path d={chart.area} className={styles.sparkArea}/><path d={chart.line} className={styles.sparkLine} vectorEffect="non-scaling-stroke"/></svg>;
  const ticks = Array.from({length: 5}, (_, index) => chart.top - (chart.top - chart.bottom) * index / 4);
  const axisDates = [0, 1, 2, 3, 4, 5].map(index => chart.start + (chart.end - chart.start) * index / 5);
  return <svg className={styles.marketChart} data-tone={lineTone} role="img" aria-labelledby={`${id}-title`} viewBox="0 0 680 190" preserveAspectRatio="xMidYMid meet">
    <title id={`${id}-title`}>{caption}</title>
    <g transform="translate(52 7)">
      {ticks.map((tick, index) => <g key={index}><line x1="0" y1={index * 39} x2="620" y2={index * 39} className={styles.chartGrid}/><text x="-7" y={index * 39 + 4} textAnchor="end" className={styles.chartLabel}>{currency === "USD" ? axisNumber.format(tick) : rate ? axisNumber.format(tick * rate.rate) : "N/A"}</text></g>)}
      <defs><linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-color)" stopOpacity=".42"/><stop offset="100%" stopColor="var(--chart-color)" stopOpacity=".02"/></linearGradient></defs><path d={chart.area} fill={`url(#${id}-fill)`}/>
      <path d={chart.line} className={styles.marketLine} vectorEffect="non-scaling-stroke"/>
      <circle cx={chart.lastX} cy={chart.lastY} r="3.1" className={styles.chartDot}/>
      {axisDates.map((value, index) => <text key={index} x={index * 124} y="177" textAnchor={index === 0 ? "start" : index === 5 ? "end" : "middle"} className={styles.chartLabel}>{month.format(new Date(value))}</text>)}
    </g>
  </svg>;
}

export function MarketCard({ market, benchmarkClose, nasdaqClose }: { market: MarketResearch | null; benchmarkClose?:MarketListing["session"]; nasdaqClose?:MarketListing["session"] }) {
  const { format: formatMoney } = useCurrency();
  const price = (value: number | null) => value === null ? "Unavailable" : formatMoney(value);
  const evidence = market?.performance;
  const [period, setPeriod] = useState<StockChartPeriod>("1d");
  const points = selectChartPeriod(chartSeries(evidence ?? null).points, period);
  const change = period==="1d"&&benchmarkClose ? benchmarkClose.change : chartReturn(evidence ?? null, period);
  const regime = market?.regime ?? "Unavailable";
  const regimeTone = regime === "Bullish trend" ? "positive" : ["High volatility", "Crisis conditions", "Bearish trend"].includes(regime) ? "caution" : "neutral";
  const nasdaq=nasdaqClose?.change??null;
  return <section className={layout.card} aria-labelledby="studio-market">
    <div className={layout.head}><h2 id="studio-market">Market overview</h2><Link href="/market-analysis">View markets →</Link></div>
    <dl className={layout.rows}>
      <div><dt>S&amp;P 500 ({market?.benchmark ?? "SPY"})</dt><dd data-tone={tone(change)}>{price(benchmarkClose?.close ?? evidence?.latestClose ?? null)} {pct(change)}{period!=="1d"&&<small> {period.toUpperCase()}</small>}</dd></div>
      <div><dt>Nasdaq (QQQ)</dt><dd data-tone={tone(nasdaq)}>{nasdaqClose?price(nasdaqClose.close)+" "+pct(nasdaq):"Unavailable"}</dd></div>
      <div><dt>Market mood</dt><dd data-tone={regimeTone==="neutral"?undefined:regimeTone}>{regime}</dd></div>
    </dl>
    <MarketTiming/>
    <details className={styles.detailNotes}><summary>Market chart &amp; historical returns</summary><div className={styles.periods} role="group" aria-label="Market chart period">{chartPeriods.map(item => <button key={item.key} type="button" aria-pressed={period === item.key} title={item.name} onClick={() => setPeriod(item.key)}>{item.label}</button>)}</div>
    {evidence ? <PerformanceChart evidence={{...evidence, points}}/> : <div className={styles.chartEmpty}>Historical market evidence unavailable</div>}
    {evidence && <div className={styles.closeMeta}><time dateTime={evidence.asOf ?? undefined} title={`${evidence.source} · Split-adjusted daily close, excludes dividends`}>{evidence.status === "stale" ? "Stale · " : ""}{dayLabel(evidence.asOf)}</time><Link href="/data-coverage" title="Data source and coverage">Data source</Link></div>}
    <MultiYearReturns evidence={evidence}/></details>
    
  </section>;
}
