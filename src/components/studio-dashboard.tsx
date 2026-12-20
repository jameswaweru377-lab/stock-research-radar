"use client";


import {OverviewReference} from "./overview-reference";
import type {MarketBreadth} from "@/lib/market/listing-snapshot";
import { WorkspaceChart } from "./workspace-chart";
import { PortfolioChartRanges, PortfolioOverviewValues, portfolioHistoryInRange, type PortfolioRange } from "./portfolio-overview-controls";
import { InvestmentOverview } from "./investment-overview";
import { MarketTiming } from "./market-today";
import layout from "./overview-layout.module.css";
import { useCurrency } from "./currency";
import Link from "next/link";
import { MultiYearReturns } from "./multi-year-returns";
import {useSessionQuoteReading,useSessionQuotes} from "./use-session-quotes";
import {usePaperMarket,usePaperQuoteSymbols,type PaperMarketReading} from "./use-paper-session";
import type { SessionQuote } from "../lib/market/session-quote";

import { CompanyLogo } from "./company-logo";
import { useNewsMonitor } from "./news-monitor";

import { useIntradayRisk } from "./intraday-risk-monitor";
import { marketSessionOpen } from "../lib/studio/market-session";
import { STUDIO_REFRESH_MS, studioRefreshDue, expireStudioRankings } from "../lib/studio/refresh-policy";
import { applyIntradayRisk } from "../lib/studio/intraday-risk";
import { applyNewsMonitor } from "../lib/studio/news-monitor";
import { observeResearchSnapshot } from "../lib/studio/research-alerts";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ClosePoint, CompanyResearch, MarketResearch, PerformanceEvidence, StudioSnapshot } from "../lib/studio/types";
import { portfolioMetrics, portfolioStorageKey, readPortfolio, type Portfolio } from "../lib/paper-portfolio";
import type {MarketListing} from "../lib/market/listing-browser";
import styles from "./studio-dashboard.module.css";
import { chartPeriods, chartSeries, selectChartPeriod, chartReturn, type StockChartPeriod } from "../lib/studio/stock-chart";


const axisNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", timeZone: "UTC" });
const clock = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi", hour12: false });
const asDate = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value) : null;
const dayLabel = (value: string | null) => { const parsed = asDate(value); return parsed ? day.format(parsed) : "Unavailable"; };
const timestamp = (value: string | null) => { const parsed = asDate(value); return parsed ? `${clock.format(parsed)} EAT` : "Unavailable"; };
const pct = (value: number | null) => value !== null && Number.isFinite(value) ? `${value > 0 ? "+" : ""}${value.toFixed(1)}%` : "—";
const tone = (value: number | null) => value === null || !Number.isFinite(value) ? "muted" : value > 0 ? "positive" : value < 0 ? "negative" : "neutral";

const AUTOMATIC_REFRESH = STUDIO_REFRESH_MS;

type StudioIcon = "report" | "target" | "news" | "alert" | "bars" | "layers" | "trend" | "check" | "arrow" | "refresh" | "info" | "clock";
const iconPaths: Record<StudioIcon, ReactNode> = {
  report: <><path d="M6 3h8l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M14 3v5h5 M8 12h7 M8 16h7 M8 7h2" /></>,
  target: <><circle cx="12" cy="12" r="9.3"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1.5"/><path d="m12 12 9-9m-5 0h5v5"/></>,
  news: <><rect x="3" y="4" width="17" height="15" rx="2"/><path d="M8 8h9M8 11h9M8 14h5M2 8v12a2 2 0 0 0 2 2h17a2 2 0 0 0 2-2V7"/></>,
  alert: <><path d="m10.2 3.7-8.5 15A1.7 1.7 0 0 0 3.2 21h17.6a1.7 1.7 0 0 0 1.5-2.3l-8.5-15a2 2 0 0 0-3.6 0Z M12 8v5"/><circle cx="12" cy="17" r=".8"/></>,
  bars: <><rect x="3" y="14" width="4" height="7" rx=".6"/><rect x="10" y="9" width="4" height="12" rx=".6"/><rect x="17" y="3" width="4" height="18" rx=".6"/></>,
  layers: <><path d="m12 3 10 5-10 5L2 8 12 3Z M2 12l10 5 10-5M2 16l10 5 10-5"/></>,
  trend: <path d="m3 17 7-7 4 4 7-9m-6 0h6v6"/>,
  check: <path d="m4 12 5 5L20 6"/>,
  arrow: <path d="M4 12h15m-5-5 5 5-5 5"/>,
  refresh: <path d="M20 10a8 8 0 0 0-14-4L4 8m0-5v5h5M4 14a8 8 0 0 0 14 4l2-2m0 5v-5h-5"/>,
  info: <><circle cx="12" cy="12" r="9.5"/><path d="M12 11v6m0-10v.5"/></>,
  clock: <><circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2"/></>,
};
function Icon({ name, size = 21 }: { name: StudioIcon; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{iconPaths[name]}</svg>;
}
function SectionTitle({ icon, children, id, warning = false }: { icon: StudioIcon; children: ReactNode; id?: string; warning?: boolean }) {
  return <h2 className={styles.sectionTitle} id={id}><span className={styles.titleIcon} data-warning={warning}><Icon name={icon} size={24} /></span>{children}</h2>;
}
function Chip({ children, kind = "neutral" }: { children: ReactNode; kind?: string }) {
  return <span className={styles.chip} data-tone={kind}>{children}</span>;
}
function Empty({ children }: { children: ReactNode }) { return <p className={styles.empty}>{children}</p>; }
function More({ href, children }: { href: string; children: ReactNode }) {
  return <Link className={styles.more} href={href}>{children}<Icon name="arrow" size={15}/></Link>;
}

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

/** Rank only supported, scored research; material flags and incomplete evidence never participate. */
export function sortResearchEvidence(companies: CompanyResearch[]) {
  const ranked = companies.filter(company => company.status === "researched" && company.performance.status === "ok" && company.fundamentals.status === "ok" && company.score !== null && Number.isFinite(company.score) && company.score >= 0 && company.score <= 100)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.symbol.localeCompare(b.symbol));
  const rankedSymbols = new Set(ranked.map(company => company.symbol));
  const attention = companies.filter(company => !rankedSymbols.has(company.symbol)).sort((a, b) => Number(b.status === "under-review") - Number(a.status === "under-review") || a.symbol.localeCompare(b.symbol));
  return { ranked, attention };
}
function MarketCard({ market, benchmarkClose, nasdaqClose }: { market: MarketResearch | null; benchmarkClose?:MarketListing["session"]; nasdaqClose?:MarketListing["session"] }) {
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
function ResearchRow({ company, ranked, rank, quote, sessionOpen }: { company: CompanyResearch; ranked: boolean; rank?:number; quote?:SessionQuote; sessionOpen:boolean }) {
  const {format} = useCurrency();
  const health=company.fundamentals.financialHealth;
  const healthTone=health==="Strong"||health==="Healthy"?"positive":health==="Weak"?"negative":health==="Mixed"?"caution":"neutral";
  const note=ranked?company.reasons[0]:company.cautions[0];
  const performance = company.performance;
  const technicals = performance.technicals;
  const historical = !sessionOpen && performance.status !== "unavailable" && performance.asOf;
  const change = quote?.changePercent ?? (historical ? performance.returns["1d"] : null);
  const price = quote?.price ?? (historical ? performance.latestClose : null);
  const displayedAt = quote?.asOf ?? (historical || null);
  const quoteSource = quote?.feed === "delayed_sip" ? "15-min delayed" : quote?.feed === "overnight" ? "Overnight" : "Live";
  return <tr aria-label={`Research profile ${company.symbol}`}>
    <td>{ranked ? rank : "—"}</td>
    <td><Link className={styles.compactTicker} href={`/stocks/${company.symbol}`} title={ranked?`Rank ${rank} · ${company.score}/100`:company.status==="under-review"?"Under review":"Evidence incomplete"}><CompanyLogo symbol={company.symbol} size={20}/><strong>{company.symbol}</strong></Link></td>
    <td title={company.name} className={styles.compactText}>{ranked?company.name:<Link href={`/stocks/${company.symbol}`}>{company.name}</Link>}</td>
    <td title={quote ? timestamp(quote.asOf)+" · "+quoteSource : displayedAt ? dayLabel(displayedAt) : undefined}>{price === null ? "N/A" : format(price)}</td>
    <td data-tone={tone(change)} title={(quote?timestamp(quote.asOf)+" · "+quoteSource:historical?"Completed daily price · "+performance.source:"Current-session price unavailable")+"; Last session: "+pct(performance.returns["1d"])+" · "+dayLabel(performance.asOf)}><strong>{change === null ? "N/A" : pct(change)}</strong></td>
    <td title={technicals?.asOf ?? undefined}>{technicals?.rsi14?.toFixed(1) ?? "—"}</td>
    <td><Chip kind={healthTone}>{health}</Chip></td>
    <td>{company.methodology?.confidence ?? "—"}</td>
    {ranked&&<><td className={styles.compactText} title={note??"Evidence unavailable"}>{note??"Evidence unavailable"}</td>
    <td><Link href={`/stocks/${company.symbol}`} aria-label={`View research ${company.symbol}`}>↗</Link></td></>}
  </tr>;
}
function CompactResearchTable({companies,quotes,ranked,sessionOpen}:{companies:CompanyResearch[];quotes:Record<string,SessionQuote>;ranked:boolean;sessionOpen:boolean}){
  return <div className={styles.compactTableWrap}><table className={styles.compactTable}><thead><tr>{["#","Symbol","Name","Price","Change %","RSI (14)","Financial Health","Evidence confidence",...(ranked?["Research Note",""]:[])].map((label,i)=><th key={i} scope="col">{label}</th>)}</tr></thead><tbody>{companies.map((company,index)=><ResearchRow key={company.symbol} company={company} ranked={ranked} rank={index+1} quote={sessionOpen && quotes[company.symbol]?.status !== "stale" && (quotes[company.symbol]?.session === "regular" || !quotes[company.symbol]?.session) ? quotes[company.symbol] : undefined} sessionOpen={sessionOpen}/>)}</tbody></table></div>;
}
function Shortlist({ companies, quotes={}, sessionOpen }: { companies: CompanyResearch[]; quotes?:Record<string,SessionQuote>; sessionOpen:boolean }) {
  const { ranked } = sortResearchEvidence(companies);
  if(!ranked.length)return <p className={styles.source}>No ranked research yet. <More href="/screener">Open screener</More></p>;
  return <section className={styles.shortlist} aria-labelledby="studio-shortlist">
    <div className={styles.sectionHeading}><SectionTitle id="studio-shortlist" icon="target">Research Shortlist</SectionTitle><More href="/screener">View all</More></div>
    {ranked.length>0&&<CompactResearchTable companies={ranked} quotes={quotes} sessionOpen={sessionOpen} ranked/>}
  </section>;
}

export function FullResearchShortlist({ companies, sessionOpen }: { companies?: CompanyResearch[]; sessionOpen: boolean }) {
  const [reading, setReading] = useState<CompanyResearch[] | null | undefined>(companies);
  useEffect(() => {
    if (companies) return;
    const controller = new AbortController();
    void fetch("/api/studio", { signal: controller.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!controller.signal.aborted) setReading(isSnapshot(data) ? expireStudioRankings(data, Date.now()).companies : null); })
      .catch(() => { if (!controller.signal.aborted) setReading(null); });
    return () => controller.abort();
  }, [companies]);
  const records = reading ?? [];
  const { ranked, attention } = sortResearchEvidence(records);
  const quotes = useSessionQuotes(records.map(company => company.symbol));
  return <section className="panel terminal-content-card" aria-labelledby="full-shortlist">
    <h2 id="full-shortlist">Companies we have studied closely</h2>
    {ranked.length ? <CompactResearchTable companies={ranked} quotes={quotes} sessionOpen={sessionOpen} ranked/> :
      <p className="muted text-sm">{reading === undefined ? "Loading research…" : reading === null ? "Research data unavailable." : "No ranked companies yet."}</p>}
    {attention.length>0&&<details className={styles.unrankedProfiles} id="unranked-research"><summary>Unranked companies ({attention.length})</summary>
      <CompactResearchTable companies={attention} quotes={quotes} sessionOpen={sessionOpen} ranked={false}/>
    </details>}
    <details className={styles.detailNotes}><summary>Methodology &amp; coverage</summary>
      <p className={styles.source}>Ranks reflect the available financial, trend and risk evidence. <Link href="/methodology">Research methodology</Link> · <Link href="/market-discovery">Screening coverage</Link></p>
    </details>
  </section>;
}
function NeedsAttention({ companies }: { companies: CompanyResearch[] }) {
  const { attention } = sortResearchEvidence(companies);
  const company = attention[0];
  return <section className={layout.card} aria-labelledby="studio-attention">
    <div className={layout.head}><SectionTitle id="studio-attention" icon="alert" warning>Needs attention</SectionTitle>{attention.length > 1 && <span className={styles.source}>{attention.length} companies</span>}</div>
    {company ? <div className={layout.body}>
      <div className={styles.attentionCompany}><Link href={`/stocks/${company.symbol}`} className={styles.companyMark} data-color="slate" aria-label={`Research ${company.symbol}`}><CompanyLogo symbol={company.symbol} size={33}/></Link><div><Link href={`/stocks/${company.symbol}`} className={styles.attentionName}>{company.name}</Link><p>{company.symbol} · {company.industry}</p></div><Chip kind={company.status === "under-review" ? "caution" : "neutral"}>{company.status === "under-review" ? "Under review" : "Incomplete"}</Chip></div>
      <p className={styles.source}><strong>Evidence</strong> · {company.cautions[0] ?? company.reasons[0] ?? "Not enough verified evidence to score."}</p>
    </div> : <Empty>{companies.length ? "No review flags identified." : "Review data unavailable."}</Empty>}
  </section>;
}
function ScoreComparison({ companies }: { companies: CompanyResearch[] }) {
  const { ranked } = sortResearchEvidence(companies);
  if(!ranked.length)return null;
  return <section className={`${styles.panel} ${styles.comparison}`} aria-labelledby="studio-comparison">
    <SectionTitle id="studio-comparison" icon="bars">How companies compare</SectionTitle>
    <p className={styles.description}>Research scores (0–100)</p><p className={styles.description}>Not validated: these scores describe what was observed, and have not been shown to predict returns. See the Strategy Lab audit.</p>
    {ranked.length ? <div className={styles.comparisonBody}><ol className={styles.scoreList}>{ranked.slice(0, 5).map(company => <li key={company.symbol}><Link href={`/stocks/${company.symbol}`} title={company.name}><CompanyLogo symbol={company.symbol} size={22}/><span>{company.name}</span></Link><div className={styles.scoreTrack} role="img" aria-label={`${company.score} out of 100`}><span style={{ width: `${company.score}%` }}/></div><strong>{Math.round(company.score ?? 0)}</strong></li>)}</ol></div> : <Empty>No comparable scores available.</Empty>}
  </section>;
}
export type PaperSummary = { cashCents:number; history:{date:string;value:number}[]; equityCents: number; gainCents: number; returnPercent: number; symbols: string[]; updatedAt: string; riskPaused: boolean };
export function summarizePaperPortfolio(portfolio: Portfolio): PaperSummary | null {
  const first = portfolio.events[0];
  if (!first || first.kind !== "start" || first.cashCents <= 0) return null;
  const metrics = portfolioMetrics(portfolio), gainCents = metrics.equityCents - first.cashCents;
  return { cashCents:portfolio.cashCents,history:portfolio.events.map(event=>({date:event.at,value:event.equityAfterCents/100})),equityCents: metrics.equityCents, gainCents, returnPercent: gainCents / first.cashCents * 100, symbols: portfolio.positions.map(position => position.symbol), updatedAt: portfolio.events[portfolio.events.length-1].at, riskPaused: portfolio.killSwitch || portfolio.drawdownLatched };
}
const paperLoading = Symbol("loading");
const paperUnavailable = Symbol("unavailable");
type PaperStorage = string | null | typeof paperLoading | typeof paperUnavailable;
function subscribePaper(listener: () => void) {
  window.addEventListener("storage", listener); window.addEventListener("radar:paper-portfolio", listener);
  return () => { window.removeEventListener("storage", listener); window.removeEventListener("radar:paper-portfolio", listener); };
}
function paperSnapshot(): PaperStorage { try { return window.localStorage.getItem(portfolioStorageKey); } catch { return paperUnavailable; } }
const paperServerSnapshot = (): PaperStorage => paperLoading;
function usePaperSummary() {
  const raw = useSyncExternalStore(subscribePaper, paperSnapshot, paperServerSnapshot);
  return useMemo(() => {
    if (raw === paperLoading) return { summary: null, ledger:null, status: "loading" as const };
    if (raw === paperUnavailable) return { summary: null, ledger:null, status: "unavailable" as const };
    const result = readPortfolio({ getItem: () => raw, setItem: () => {} });
    return result.status === "ready" ? { summary: summarizePaperPortfolio(result.portfolio), ledger:result.portfolio,status: "ready" as const } : { summary: null, ledger:null,status: result.status };
  }, [raw]);
}
function PortfolioCard({ portfolio, status, market }: { portfolio: PaperSummary | null; status?: string;market?:PaperMarketReading }) {
  const { format: formatMoney } = useCurrency();
  const price = (value: number | null) => value === null ? "Unavailable" : formatMoney(value);
  const live=market?.display;
  const hasMarket=Boolean(market);
  const equity=hasMarket?live?.equityCents??null:portfolio?.equityCents??null;
  const gain=hasMarket?live?.gainCents??null:portfolio?.gainCents??null;
  const totalReturn=hasMarket?live?.returnPercent??null:portfolio?.returnPercent??null;
  const dayGain=live?.dayChangeCents??null;
  const dayReturn=live?.dayReturnPercent??null;
  const [selectedRange, setSelectedRange] = useState<PortfolioRange | null>(null);
  const range = selectedRange ?? (hasMarket ? "1d" : "all");
  const showSession = range === "1d" && hasMarket && Boolean(market?.points.length);
  const history = portfolio?.history ?? [];
  const rangedHistory = portfolioHistoryInRange(history, range);
  const points = showSession ? market?.points ?? [] : rangedHistory.length ? rangedHistory : range === "1d" ? history : [];
  const chartLabel = showSession ? market?.value?.sessionOpen ? "Observed paper equity this US session" : "Last observed paper equity session" : "Recorded paper portfolio equity";
  if(!portfolio && (status==="empty"||status==="ready"||status==="invalid"||status==="unavailable")) return <section className={`${styles.panel} ${styles.portfolio} terminal-portfolio-card`} aria-labelledby="studio-portfolio" data-empty-card>
    <div className="terminal-portfolio-heading"><SectionTitle id="studio-portfolio" icon="layers">Paper Portfolio</SectionTitle></div>
    <div className="radar-empty-card"><p><strong>{status==="empty"||status==="ready"?"No paper portfolio yet":"Paper portfolio can’t be read on this browser"}</strong></p>
      <p className="muted">{status==="empty"||status==="ready"?"Practise buying and selling with virtual cash. No real money is used.":"This browser is blocking saved data, so practice trades can’t be kept here."}</p>
      {(status==="empty"||status==="ready")&&<Link className="action" href="/market-analysis">Start paper trading</Link>}</div>
  </section>;
  return <section className={`${styles.panel} ${styles.portfolio} terminal-portfolio-card`} aria-labelledby="studio-portfolio">
    <div className="terminal-portfolio-heading"><SectionTitle id="studio-portfolio" icon="layers">Paper Portfolio</SectionTitle></div>
    <p className={styles.description}>Virtual cash · Browser-local simulation</p>
    <PortfolioOverviewValues valueLabel={!hasMarket?"Recorded equity":live?.kind==="last-observed"?"Last observed equity":"Current equity"}
      value={equity===null?null:equity/100} totalReturn={totalReturn} profitLoss={gain===null?null:gain/100}
      formatMoney={formatMoney} formatPercent={pct}/>
    <p className={styles.description}>{market?.value?.sessionOpen ? "Today’s US session" : "Last observed US session"}: <strong data-tone={tone(dayGain)}>{dayGain!==null&&dayGain>0?"+":""}{price(dayGain===null?null:dayGain/100)} · {pct(dayReturn)}</strong>{live?.at && <small className="terminal-observation-time"> · {timestamp(live.at)}</small>}</p>
    <div className="terminal-portfolio-chart">
      <WorkspaceChart points={points} label={chartLabel} intraday={showSession && market?.value?.sessionOpen===true} format={formatMoney}
        emptyMessage={portfolio ? "Waiting for saved portfolio observations." : status === "loading" ? "Checking local ledger…" : status === "invalid" || status === "unavailable" ? "Local ledger unavailable." : "No paper portfolio yet."}/>
    </div>
    <PortfolioChartRanges label="Paper portfolio history period" range={range} onChange={setSelectedRange}/>
    <div>{portfolio && <details className={styles.detailNotes}><summary>Portfolio information & data source</summary><p className={styles.description}>Available cash: {price(portfolio.cashCents/100)}</p>{!showSession&&<p className={styles.provenance}>Recorded ledger history · Simulated marks and fills.</p>}
      {hasMarket&&<p className={styles.provenance}>{live?.kind==="last-observed"?"Last observed; not live.":market?.value?.sessionOpen?"Alpaca IEX · Quotes checked every minute while visible.":"US session closed · automatic quotes paused."} {live?.at?"Checked "+timestamp(live.at)+".":""} {market?.value?.covered??0}/{portfolio.symbols.length} current holdings covered. Daily change uses the portfolio at the preceding close (or starting cash for a new ledger).</p>}
      <p className={styles.holdings}><strong>Holdings ({portfolio.symbols.length})</strong><span>{portfolio.symbols.length ? portfolio.symbols.join(" · ") : "No positions held"}</span></p>
      <p className={styles.provenance}>{portfolio.riskPaused ? "Risk controls active · New exposure may be paused. " : ""}Last ledger update {timestamp(portfolio.updatedAt)}.</p>
      </details>}</div>
    <div className="terminal-portfolio-footer"><More href="/portfolio">Open paper portfolio</More><Link className="control" href="/market-analysis">Paper trade</Link></div>
  </section>;
}

export type TopRanked={symbol:string;price:number|null;position:number;name?:string;score?:number;monthReturn?:number|null;snapshotDate?:string;factor?:string|null};
function TopRankedCard({rows}:{rows:TopRanked[]}){
  const {format}=useCurrency();
  return <section className={layout.card} aria-label="Top ranked this month">
    <div className={layout.head}><h2>Top ranked this month</h2><Link href="/ranked?view=companies">See all →</Link></div>
    {rows.length?<ol className={layout.rows}>{rows.map(row=><li key={row.symbol}><Link className="radar-reference-ranked-symbol" href={"/stocks/"+encodeURIComponent(row.symbol)}><span>{row.position}.</span><CompanyLogo symbol={row.symbol} size={22}/><b>{row.symbol}</b></Link><strong>{row.price===null?"—":format(row.price)}</strong></li>)}</ol>:<p className={layout.note}>Ranked list unavailable right now.</p>}
    <p className={layout.note}>Last close. Not a buy or sell signal.</p>
  </section>;
}
function PaperFigure({portfolio,status,market}:{portfolio:PaperSummary|null;status?:string;market?:PaperMarketReading}){
  const {format}=useCurrency();
  const live=market?.display,equity=market?live?.equityCents??null:portfolio?.equityCents??null,returned=market?live?.returnPercent??null:portfolio?.returnPercent??null;
  const unreadable=status==="invalid"||status==="unavailable";
  return <div className={`${layout.card} ${layout.kpi}`}><span>Paper practice</span>
    <strong>{portfolio?equity===null?"—":format(equity/100):unreadable?"Unavailable":status==="loading"?"…":"Not started"}</strong>
    {portfolio?<><span data-tone={tone(returned)}>{pct(returned)} · virtual cash</span><Link href="/portfolio">Open paper portfolio</Link></>:unreadable?<span>This browser is blocking saved data.</span>:<><span>Practise with virtual cash.</span><Link href="/market-analysis">Start paper trading</Link></>}
  </div>;
}

type DashboardViewProps = { nasdaqClose?:MarketListing["session"]; topRanked?:TopRanked[]; benchmarkClose?:MarketListing["session"]; snapshot: StudioSnapshot | null; portfolio: PaperSummary | null; portfolioStatus?: string; riskStatus?:string; sessionOpen?:boolean; quotes?:Record<string,SessionQuote>;paperMarket?:PaperMarketReading };
export function StudioDashboardView({ benchmarkClose,nasdaqClose,topRanked=[],snapshot, portfolio, portfolioStatus, riskStatus, sessionOpen=true, quotes,paperMarket }: DashboardViewProps) {
  const companies=snapshot?.companies ?? [], hasRanked=sortResearchEvidence(companies).ranked.length>0;
  return <div className={styles.dashboard} data-terminal-dashboard>
    <h1 className="sr-only">Today</h1>
    <InvestmentOverview
      paper={portfolio ? <div aria-label="Paper practice" className="radar-paper-overview"><PortfolioCard portfolio={portfolio} status={portfolioStatus} market={paperMarket}/></div> : <PaperFigure portfolio={portfolio} status={portfolioStatus} market={paperMarket}/>} 
      market={<MarketCard market={snapshot?.market ?? null} benchmarkClose={benchmarkClose} nasdaqClose={nasdaqClose}/>}
      attention={<NeedsAttention companies={companies}/>}
      ranked={<TopRankedCard rows={topRanked}/>}/>
    {hasRanked&&<div className={styles.overviewGrid}>
      <Shortlist companies={companies} quotes={quotes} sessionOpen={sessionOpen}/>
      <ScoreComparison companies={companies}/>
    </div>}
    {riskStatus && <p className={styles.source} role="status">{riskStatus}</p>}
  </div>;
}
function isSnapshot(value: unknown): value is StudioSnapshot {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<StudioSnapshot>;
  return data.liveExecution === false && typeof data.generatedAt === "string" && Number.isFinite(Date.parse(data.generatedAt)) &&
    typeof data.summary === "string" && !!data.market?.performance && Array.isArray(data.market.performance.points) && !!data.market.performance.returns &&
    Array.isArray(data.companies) && data.companies.every(company => !!company.performance?.returns && Array.isArray(company.performance.points) && !!company.fundamentals && Array.isArray(company.reasons) && Array.isArray(company.cautions)) &&
    !!data.news && Array.isArray(data.news.items) && data.news.items.every(item => Array.isArray(item.symbols)) && !!data.report && Array.isArray(data.report.bullets);
}

export function StudioDashboard({benchmarkClose,nasdaqClose,dowClose,russellClose,breadth,topRanked,strongDown,strongWindows,strongDay,strongSessions,comingUp,comingUpComplete,initialTime=0}:{comingUpComplete?:boolean;comingUp?:import("@/lib/calendar/items").CalendarItem[];strongSessions?:{daily:string|null;high:string|null};strongWindows?:import("@/lib/market/strong-but-down").StrongWindowRow[];strongDay?:ReturnType<typeof import("@/lib/market/strong-but-down").strongDay>;strongDown?:import("@/lib/market/strong-but-down").StrongButDownRow[];benchmarkClose?:MarketListing["session"];nasdaqClose?:MarketListing["session"];dowClose?:MarketListing["session"];russellClose?:MarketListing["session"];breadth?:MarketBreadth;topRanked?:TopRanked[];initialTime?:number}={}) {
  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const lastRequested = useRef(0);
  const inFlight = useRef(false);
  const { summary: portfolio,ledger,status: portfolioStatus } = usePaperSummary();
  const paperSymbols=usePaperQuoteSymbols(ledger);
  const paperQuotes=useSessionQuoteReading(paperSymbols,60_000);
  const paperMarket=usePaperMarket(ledger,paperQuotes.quotes,paperQuotes.checkedAt);
  const monitor=useNewsMonitor();
  const risk=useIntradayRisk();
  const displayedSnapshot=useMemo(()=>snapshot?expireStudioRankings(applyIntradayRisk(applyNewsMonitor(snapshot,monitor.reading),risk.reading,new Date(risk.now),risk.holds),risk.now):null,[snapshot,monitor.reading,risk]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      inFlight.current = true;
      lastRequested.current = Date.now();
      try {
        const response = await fetch("/api/studio", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) {
          if (!controller.signal.aborted && (response.status === 401 || response.status === 403)) setSnapshot(null);
          return;
        }
        const data: unknown = await response.json();
        if (!controller.signal.aborted && isSnapshot(data)) {
          setSnapshot(data);
          observeResearchSnapshot(data);
        }
      } catch {
        // Keep the last verified snapshot visible when a refresh fails.
      } finally {
        if (!controller.signal.aborted) inFlight.current = false;
      }
    }
    void load();
    const check=()=>{if(studioRefreshDue(Date.now(),lastRequested.current,document.visibilityState==="visible",inFlight.current))setRequestVersion(version=>version+1);};
    const refresh = window.setInterval(check, Math.min(60_000,AUTOMATIC_REFRESH));
    document.addEventListener("visibilitychange",check);
    return () => { controller.abort(); inFlight.current=false; window.clearInterval(refresh); document.removeEventListener("visibilitychange",check); };
  }, [requestVersion]);
  return <OverviewReference benchmarkClose={benchmarkClose} nasdaqClose={nasdaqClose} dowClose={dowClose} russellClose={russellClose} breadth={breadth} topRanked={topRanked} strongDown={strongDown} strongWindows={strongWindows} strongDay={strongDay} strongSessions={strongSessions} comingUp={comingUp} comingUpComplete={comingUpComplete} initialTime={initialTime} paperMarket={paperMarket} snapshot={displayedSnapshot} portfolio={portfolio} portfolioStatus={portfolioStatus} ledger={ledger}/>;
}
