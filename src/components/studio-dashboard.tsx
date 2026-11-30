"use client";
import {accountingHighlights,accountingValue} from "../lib/studio/accounting-highlights";

import { WorkspaceChart } from "./workspace-chart";
import { PortfolioChartRanges, PortfolioOverviewValues, portfolioHistoryInRange, type PortfolioRange } from "./portfolio-overview-controls";
import { InvestmentOverview } from "./investment-overview";
import { useCurrency } from "./currency";
import Link from "next/link";
import { MultiYearReturns } from "./multi-year-returns";
import {useSessionQuoteReading,useSessionQuotes} from "./use-session-quotes";
import {usePaperMarket,usePaperQuoteSymbols,type PaperMarketReading} from "./use-paper-session";
import type { SessionQuote } from "../lib/market/session-quote";
import { shortlistReturns } from "../lib/studio/overview-layout";
import { CompanyLogo } from "./company-logo";
import { useNewsMonitor } from "./news-monitor";
import { evidenceConfidence } from "../lib/studio/research-confidence";
import { LunaEventPanel } from "./luna-event-panel";
import { useIntradayRisk } from "./intraday-risk-monitor";
import { marketSessionOpen } from "../lib/studio/market-session";
import { STUDIO_REFRESH_MS, studioRefreshDue, expireStudioRankings } from "../lib/studio/refresh-policy";
import { applyIntradayRisk } from "../lib/studio/intraday-risk";
import { applyNewsMonitor } from "../lib/studio/news-monitor";
import { observeResearchSnapshot } from "../lib/studio/research-alerts";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { RESEARCH_POOL_LIMIT } from "../lib/studio/research-capacity";
import type { ClosePoint, CompanyResearch, MarketResearch, PerformanceEvidence, StudioSnapshot } from "../lib/studio/types";
import { portfolioMetrics, portfolioStorageKey, readPortfolio, type Portfolio } from "../lib/paper-portfolio";
import styles from "./studio-dashboard.module.css";
import { chartPeriods, chartSeries, selectChartPeriod, chartReturn, type StockChartPeriod } from "../lib/studio/stock-chart";
import { MarketHeatmap, ResearchTreemap } from "./market-heatmap";

const axisNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", timeZone: "UTC" });
const clock = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi", hour12: false });
const asDate = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value) : null;
const dayLabel = (value: string | null) => { const parsed = asDate(value); return parsed ? day.format(parsed) : "Unavailable"; };
const timestamp = (value: string | null) => { const parsed = asDate(value); return parsed ? `${clock.format(parsed)} EAT` : "Unavailable"; };
const pct = (value: number | null) => value !== null && Number.isFinite(value) ? `${value > 0 ? "+" : ""}${value.toFixed(1)}%` : "Unavailable";
const tone = (value: number | null) => value === null || !Number.isFinite(value) ? "muted" : value > 0 ? "positive" : value < 0 ? "negative" : "neutral";

const AUTOMATIC_REFRESH = STUDIO_REFRESH_MS;
const MANUAL_REFRESH = 60_000;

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
  const price = (value: number | null) => value === null ? "Unavailable" : formatMoney(value);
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
function MarketCard({ market, companies,quotes }: { market: MarketResearch | null; companies: CompanyResearch[];quotes?:Record<string,SessionQuote> }) {
  const { format: formatMoney } = useCurrency();
  const price = (value: number | null) => value === null ? "Unavailable" : formatMoney(value);
  const evidence = market?.performance;
  const [period, setPeriod] = useState<StockChartPeriod>("1m");
  const points = selectChartPeriod(chartSeries(evidence ?? null).points, period);
  const change = chartReturn(evidence ?? null, period);
  const regime = market?.regime ?? "Unavailable";
  const regimeTone = regime === "Bullish trend" ? "positive" : ["High volatility", "Crisis conditions", "Bearish trend"].includes(regime) ? "caution" : "neutral";
  return <section className={`${styles.panel} ${styles.market}`} aria-labelledby="studio-market">
    <div className={styles.marketTop}><div><div className={styles.marketHeading}><h2 id="studio-market">Market overview</h2><span>{market ? `${market.benchmark} · US market tracker` : "SPY · US market tracker"}</span></div>
      <div className={styles.marketMetrics}><strong><CompanyLogo symbol={market?.benchmark ?? "SPY"} size={27}/> {market?.benchmark ?? "SPY"} {price(evidence?.latestClose ?? null)}</strong><span data-tone={tone(change)}>{pct(change)}<small> {period==="1d"?"Last session":period.toUpperCase()}</small></span></div></div>
      <Chip kind={regimeTone}><Icon name="trend" size={13}/>{regime}</Chip></div>
    <div className={styles.periods} role="group" aria-label="Market chart period">{chartPeriods.map(item => <button key={item.key} type="button" aria-pressed={period === item.key} title={item.name} onClick={() => setPeriod(item.key)}>{item.label}</button>)}</div>
    {evidence ? <PerformanceChart evidence={{...evidence, points}}/> : <div className={styles.chartEmpty}>Historical market evidence unavailable</div>}
    {evidence && <div className={styles.closeMeta}><time dateTime={evidence.asOf ?? undefined} title={`${evidence.source} · Split-adjusted daily close, excludes dividends`}>{evidence.status === "stale" ? "Stale · " : ""}{dayLabel(evidence.asOf)}</time><Link href="/data-coverage" title="Data source and coverage">Data source</Link></div>}
    <MultiYearReturns evidence={evidence}/>
    <MarketHeatmap companies={companies} quotes={quotes}/>
  </section>;
}
function ResearchRow({ company, ranked, rank, quote }: { company: CompanyResearch; ranked: boolean; rank?:number; quote?:SessionQuote }) {
  const { fundamentals: f, performance: p } = company;
  const quality=accountingHighlights(f.accountingQuality);
  const healthTone = f.financialHealth === "Strong" || f.financialHealth === "Healthy" ? "positive" : f.financialHealth === "Weak" ? "negative" : f.financialHealth === "Mixed" ? "caution" : "neutral";
  const biotech=/biotech|biopharma|pharma|therapeutic|clinical/i.test(company.industry);
  const b=f.biotechValuation;
  const peerLabel = biotech ? "Biotech-specific evidence" : company.peerValuation?.basis === "industry" && company.peerValuation.medianPe !== null && f.pe !== null ? (f.pe < company.peerValuation.medianPe ? "Below peer median" : f.pe > company.peerValuation.medianPe ? "Above peer median" : "At peer median") : company.peerValuation && f.pe !== null ? "Limited peer data" : f.valuation;
  const valuationTone = f.valuation === "Higher multiple" ? "caution" : f.valuation === "Unassessed" || f.valuation === "Not meaningful" ? "neutral" : "info";
  const status = ranked ? "Evidence assessed" : company.status === "under-review" ? "Under review" : "Evidence incomplete";
  const incompleteReason = company.cautions.find(c=>/ranking (?:paused|withheld)|incomplete|unavailable|requires a fresh/i.test(c)) ?? company.cautions[0] ?? "Evidence not complete";
  return <article className={styles.researchRow} aria-label={`Research profile ${company.symbol}`}>
    <div className={styles.company}>
      <Link href={`/stocks/${company.symbol}`} className={styles.companyMark} data-color={company.sector === "Healthcare" ? "violet" : company.sector === "Energy" ? "slate" : company.sector === "Consumer discretionary" ? "cyan" : "blue"} aria-label={`Research ${company.symbol}`}><CompanyLogo symbol={company.symbol} size={35}/></Link>
      <div className={styles.companyName}><Link href={`/stocks/${company.symbol}`}>{company.name}</Link><p>{company.symbol} · {company.industry}{company.discovery ? " · New discovery" : ""}</p><Chip kind={ranked ? "positive" : company.status === "under-review" ? "caution" : "neutral"}>{ranked && <Icon name="check" size={12}/>} {status}</Chip>{ranked && rank!==undefined && <span className={styles.rankScore} aria-label={`Rank ${rank}, research score ${company.score} out of 100`}>#{rank} · {company.score}/100</span>}</div>
    </div>
    <div className={styles.performanceCell}>
      <PerformanceChart evidence={p} spark/>
      <div className={styles.shortlistPerformance}>
        <p className={styles.performanceHeading}>Today’s US session: <strong data-tone={tone(quote?.changePercent??null)}>{quote?pct(quote.changePercent):"Current-session price unavailable"}</strong>{quote&&<small> · IEX trade {timestamp(quote.asOf)}</small>}</p>
        <p className={styles.performanceHeading}>Price returns · latest close {dayLabel(p.asOf)}{p.status === "stale" ? " · Stale" : ""}</p>
        <div className={styles.performancePeriods} aria-label="Historical price returns">
          {shortlistReturns(p).map(period => <div className={styles.performancePeriod} key={period.key} title={period.title}>
            <span>{period.label}</span>
            <strong data-tone={tone(period.value)}>{period.value === null ? "N/A" : pct(period.value)}</strong>
          </div>)}
        </div>
      </div>
    </div>
    <div className={styles.healthCell}><p>Financial health</p><Chip kind={healthTone}>{f.financialHealth}</Chip>{quality?<><p className={styles.rowDate}>SEC accounting evidence: {quality.available}/{quality.total}{quality.available===0?" · Unavailable":""}</p>{quality.observations.slice(0,2).map(o=><p key={o.metric} className={styles.rowDate} title={o.basis}>{o.label}: <strong>{accountingValue(o)}</strong> · {o.periodEnd}</p>)}</>:<p className={styles.rowDate}>Expanded accounting evidence: awaiting refresh</p>}</div>
    <div className={styles.valuationCell}><p>Valuation</p><Chip kind={company.peerValuation?.basis === "neutral" ? "neutral" : valuationTone}>{peerLabel}</Chip>{biotech&&b&&<p className={styles.rowDate}>Cash runway: {b.cashRunwayMonths===null?"Unavailable / non-negative operating cash flow":b.cashRunwayMonths.toFixed(1)+" months (historical burn)"} · Market cap / annual sales: {b.marketCapToAnnualRevenue===null?"Unavailable":b.marketCapToAnnualRevenue.toFixed(1)+"×"} · Market cap / cash: {b.marketCapToCash===null?"Unavailable":b.marketCapToCash.toFixed(1)+"×"} · Research only, score unchanged.</p>}{company.verifiedPeerEvidence&&<p className={styles.rowDate}>Verified SEC / market peers: {company.verifiedPeerEvidence.symbols.join(", ")} · Score {company.verifiedPeerEvidence.beforeScore} → {company.verifiedPeerEvidence.afterScore} · Rank {company.verifiedPeerEvidence.beforeRank} → {company.verifiedPeerEvidence.afterRank}</p>}{ranked&&<p className={styles.rowDate}>Evidence confidence: {evidenceConfidence(company)}{evidenceConfidence(company)==='limited'&&<> · <a href="#ai-verification" className="underline">AI review</a></>}</p>}{!ranked&&<p className={styles.rowDate}>{incompleteReason}</p>}</div>
  </article>;
}
function Shortlist({ companies,discovery,quotes={} }: { companies: CompanyResearch[];discovery?:StudioSnapshot["discovery"];quotes?:Record<string,SessionQuote> }) {
  const { ranked, attention } = sortResearchEvidence(companies);
  return <section className={styles.shortlist} aria-labelledby="studio-shortlist">
    <div className={styles.sectionHeading}><SectionTitle id="studio-shortlist" icon="target">Your research shortlist</SectionTitle><More href="/screener">Core research</More></div>
    <p className={styles.source} role="status">{ranked.length}/{RESEARCH_POOL_LIMIT} ranked · {companies.length}/{RESEARCH_POOL_LIMIT} research profiles. Ranked highest research score first. Long-term research priority considers financial health, durable growth, valuation, trend and risk, not price gains alone. It is not a buy recommendation or a prediction of today’s price. Current-session returns use IEX trades versus the prior IEX close; completed-session history is separate. <Link href="/methodology" className="underline">Durable v2.2 methodology</Link>. {discovery && <>{discovery.sampled.toLocaleString("en-US")} listings scanned · {discovery.selected} daily discoveries · {discovery.sampleDate}. {discovery.reason ?? ""} <Link href="/market-discovery" className="underline">View daily discovery</Link></>}</p>
    {discovery?.issuerScreen&&<p className={styles.source}>{discovery.issuerScreen.attempted.toLocaleString("en-US")} of {discovery.issuerScreen.issuers.toLocaleString("en-US")} issuers financially screened · {discovery.issuerScreen.verified.toLocaleString("en-US")} verified health and growth · {discovery.issuerScreen.pending.toLocaleString("en-US")} awaiting first financial screen. A scan is not a completed research score. Screening runs in batches of up to 20 per 30-minute market slot, subject to resource limits.</p>}
    {ranked.length ? <div className={styles.researchRows}>{ranked.map((company,index) => <ResearchRow key={company.symbol} company={company} ranked={true} rank={index+1} quote={quotes[company.symbol]}/>)}</div> : <div className={`${styles.panel} ${styles.shortlistEmpty}`}><Empty>{companies.length?"No company currently meets all evidence requirements.":"Company research is not available yet."}</Empty></div>}
    {attention.length>0&&<details className={styles.unrankedProfiles} id="unranked-research" open={ranked.length===0||undefined}><summary>{attention.length} unranked companies · review or incomplete evidence</summary><div className={styles.researchRows}>{attention.map(company=><ResearchRow key={company.symbol} company={company} ranked={false} quote={quotes[company.symbol]}/>)}</div></details>}
  </section>;
}
function NeedsAttention({ companies }: { companies: CompanyResearch[] }) {
  const { attention } = sortResearchEvidence(companies);
  const company = attention[0];
  return <section className={`${styles.panel} ${styles.attention}`} aria-labelledby="studio-attention">
    <div className={styles.attentionHead}><SectionTitle id="studio-attention" icon="alert" warning>Needs attention</SectionTitle>{attention.length > 1 && <span className={styles.source}>{attention.length} profiles</span>}</div>
    {company ? <div className={styles.attentionBody}>
      <div className={styles.attentionCompany}><Link href={`/stocks/${company.symbol}`} className={styles.companyMark} data-color="slate" aria-label={`Research ${company.symbol}`}><CompanyLogo symbol={company.symbol} size={33}/></Link><div><Link href={`/stocks/${company.symbol}`} className={styles.attentionName}>{company.name}</Link><p>{company.symbol} · {company.industry}</p></div><Chip kind={company.status === "under-review" ? "caution" : "neutral"}>{company.status === "under-review" ? "Under review" : "Incomplete"}</Chip></div>
      <div className={styles.attentionDetails}><div><PerformanceChart evidence={company.performance} spark/><strong data-tone={company.performance.status === "stale" ? "muted" : tone(company.performance.returns["1y"])}>{pct(company.performance.returns["1y"])}</strong><small>1Y price return{company.performance.status === "stale" ? " · Stale" : ""}</small></div><p><strong>Review: </strong>{company.cautions[0] ?? company.reasons[0] ?? "Not enough validated evidence to compute a research score."}</p></div>
      {attention.length > 1 && <More href="#unranked-research">Review other companies</More>}
    </div> : <Empty>{companies.length ? "No review flags identified." : "Review data unavailable."}</Empty>}
  </section>;
}
function ScoreComparison({ companies }: { companies: CompanyResearch[] }) {
  const { ranked } = sortResearchEvidence(companies);
  return <section className={`${styles.panel} ${styles.comparison}`} aria-labelledby="studio-comparison">
    <SectionTitle id="studio-comparison" icon="bars">How companies compare</SectionTitle>
    <p className={styles.description}>Research scores (0–100)</p>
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
  const showSession = range === "1d" && hasMarket;
  const points = showSession ? market?.points ?? [] : portfolioHistoryInRange(portfolio?.history ?? [], range);
  const chartLabel = showSession ? "Observed paper equity this US session" : "Recorded paper portfolio equity";
  return <section className={`${styles.panel} ${styles.portfolio}`} aria-labelledby="studio-portfolio">
    <SectionTitle id="studio-portfolio" icon="layers">Paper portfolio</SectionTitle>
    <p className={styles.description}>Virtual cash · Browser-local simulation</p>
    {portfolio ? <>
      <PortfolioOverviewValues valueLabel={!hasMarket?"Recorded equity":live?.kind==="last-observed"?"Last observed equity":"Current equity"}
        value={equity===null?null:equity/100} totalReturn={totalReturn} profitLoss={gain===null?null:gain/100}
        formatMoney={formatMoney} formatPercent={pct}/>
      {hasMarket&&<p className={styles.description}>Today’s US session: <strong data-tone={tone(dayGain)}>{dayGain!==null&&dayGain>0?"+":""}{price(dayGain===null?null:dayGain/100)} · {pct(dayReturn)}</strong></p>}
      <p className={styles.description}>Available cash: {price(portfolio.cashCents/100)}</p>
      {points.length ? <WorkspaceChart points={points} label={chartLabel} intraday={showSession} format={formatMoney}/>
        : <p className={styles.source} role="status">{showSession ? "Waiting for a complete current-session portfolio observation." : "No recorded paper equity in this range."}</p>}
      <PortfolioChartRanges label="Paper portfolio history period" range={range} onChange={setSelectedRange}/>
      {!showSession&&<p className={styles.provenance}>Recorded ledger history · Simulated marks and fills.</p>}
      {hasMarket&&<p className={styles.provenance}>{live?.kind==="last-observed"?"Last observed; not live.":market?.value?.sessionOpen?"Alpaca IEX · Quotes checked every minute while visible.":"US session closed · automatic quotes paused."} {live?.at?"Checked "+timestamp(live.at)+".":""} {market?.value?.covered??0}/{portfolio.symbols.length} current holdings covered. Daily change uses the portfolio at the preceding close (or starting cash for a new ledger).</p>}
      <p className={styles.holdings}><strong>Holdings ({portfolio.symbols.length})</strong><span>{portfolio.symbols.length ? portfolio.symbols.join(" · ") : "No positions held"}</span></p>
      <p className={styles.provenance}>{portfolio.riskPaused ? "Risk controls active · New exposure may be paused. " : ""}Last ledger update {timestamp(portfolio.updatedAt)}.</p>
      <div className="flex flex-wrap items-center justify-between gap-2"><More href="/portfolio">Open paper portfolio</More><Link className="control" href="/market-analysis">Paper trade</Link></div>
    </> : <><div className={styles.portfolioEmpty}><Icon name="layers" size={23}/><div><strong>{status === "loading" ? "Checking local ledger" : status === "invalid" || status === "unavailable" ? "Local ledger unavailable" : "No paper portfolio yet"}</strong><p>{status === "loading" ? "Loading browser-local data." : status === "invalid" || status === "unavailable" ? "Stored data could not be verified." : "Initialize a virtual cash balance to track simulated research ideas."}</p></div></div><div className="flex flex-wrap items-center justify-between gap-2"><More href="/portfolio">Open paper portfolio</More><Link className="control" href="/market-analysis">Paper trade</Link></div></>}
  </section>;
}

function MarketTicker({ snapshot,quotes={} }: { snapshot: StudioSnapshot | null;quotes?:Record<string,SessionQuote> }) {
  const {ranked,attention}=sortResearchEvidence(snapshot?.companies ?? []);
  const companies=[...ranked,...attention];
  const links = (duplicate = false) => companies.map(company => <Link tabIndex={duplicate ? -1 : undefined} key={company.symbol} href={`/stocks/${encodeURIComponent(company.symbol)}`} title={company.name}><CompanyLogo symbol={company.symbol} size={22}/><strong>{company.symbol}</strong><span data-tone={tone(quotes[company.symbol]?.changePercent ?? null)}>{pct(quotes[company.symbol]?.changePercent ?? null)}</span></Link>);
  return <nav className={styles.ticker} aria-label="Tracked stocks and today’s US session returns"><span className={styles.tickerLabel}>US markets <small>Today · IEX</small></span><div className={styles.tickerWindow}><div className={styles.tickerTrack} data-moving={companies.length > 1}><div className={styles.tickerGroup}>{links()}</div><div className={styles.tickerGroup} aria-hidden="true">{links(true)}</div></div></div></nav>;

}

type StudioState = "loading" | "ready" | "error" | "refreshing";
type DashboardViewProps = { snapshot: StudioSnapshot | null; state: StudioState; portfolio: PaperSummary | null; portfolioStatus?: string; onRefresh: () => void; refreshDisabled: boolean; riskStatus?:string; quotes?:Record<string,SessionQuote>;paperMarket?:PaperMarketReading };
export function StudioDashboardView({ snapshot, state, portfolio, portfolioStatus, onRefresh, refreshDisabled, riskStatus, quotes,paperMarket }: DashboardViewProps) {
  return <div className={styles.dashboard}>
    <MarketTicker snapshot={snapshot} quotes={quotes}/>
    <header className={styles.workspaceMeta}><div><h1>Research Studio</h1></div><div className={styles.workspaceStatus}><span className={styles.statusLabel} role="status" data-tone={state === "error" || (state === "ready" && snapshot?.report.status === "partial") ? "caution" : state === "ready" ? "positive" : "neutral"}><span aria-hidden="true"/>{state === "loading" ? "Gathering data…" : state === "refreshing" ? "Refreshing evidence…" : state === "error" ? (snapshot ? "Refresh unavailable · last verified snapshot" : "Research data unavailable") : snapshot?.report.status === "partial" ? "Partial evidence" : "Research snapshot ready"}</span>{snapshot && <time dateTime={snapshot.generatedAt}>Updated {timestamp(snapshot.generatedAt)}</time>}<button className={styles.refreshButton} type="button" aria-label="Refresh research snapshot" title={refreshDisabled ? "Refreshes are bounded to prevent excessive provider requests" : "Refresh evidence"} onClick={onRefresh} disabled={refreshDisabled}><Icon name="refresh" size={16}/><span>Refresh</span></button></div></header>
    <InvestmentOverview paper={<PortfolioCard portfolio={portfolio} status={portfolioStatus} market={paperMarket}/>}/>
    {riskStatus && <p className={styles.source} role="status">{riskStatus}</p>}
    <Shortlist companies={snapshot?.companies ?? []} discovery={snapshot?.discovery} quotes={quotes}/>
    <div className={styles.bottomGrid}><ScoreComparison companies={snapshot?.companies ?? []}/><NeedsAttention companies={snapshot?.companies ?? []}/></div>
    <div className={styles.upperGrid}>
      <section className={`${styles.panel} ${styles.researchMap}`} aria-label="Research shortlist heatmap"><ResearchTreemap companies={snapshot?.companies ?? []} benchmark={snapshot?.market.performance ?? null} ranked={sortResearchEvidence(snapshot?.companies ?? []).ranked} quotes={quotes}/></section><MarketCard market={snapshot?.market ?? null} companies={snapshot?.companies ?? []} quotes={quotes}/>
    </div>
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

export function StudioDashboard() {
  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [state, setState] = useState<StudioState>("loading");
  const [refreshDisabled, setRefreshDisabled] = useState(true);
  const [requestVersion, setRequestVersion] = useState(0);
  const lastRequested = useRef(0);
  const inFlight = useRef(false);
  const { summary: portfolio,ledger,status: portfolioStatus } = usePaperSummary();
  const paperSymbols=usePaperQuoteSymbols(ledger);
  const paperQuotes=useSessionQuoteReading(paperSymbols,60_000);
  const paperMarket=usePaperMarket(ledger,paperQuotes.quotes,paperQuotes.checkedAt);
  const monitor=useNewsMonitor();
  const risk=useIntradayRisk();
  const quotes=useSessionQuotes((snapshot?.companies??[]).map(c=>c.symbol));
  const displayedSnapshot=useMemo(()=>snapshot?expireStudioRankings(applyIntradayRisk(applyNewsMonitor(snapshot,monitor.reading),risk.reading,new Date(risk.now),risk.holds),risk.now):null,[snapshot,monitor.reading,risk]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      inFlight.current = true;
      lastRequested.current = Date.now();
      setRefreshDisabled(true);
      setState(requestVersion === 0 ? "loading" : "refreshing");
      try {
        const response = await fetch("/api/studio", { signal: controller.signal, cache: "no-store" });
        const payload: unknown = response.ok ? await response.json() : null;
        const data = payload && typeof payload === "object" && "snapshot" in payload ? payload.snapshot : payload;
        if (!controller.signal.aborted) {
          if (isSnapshot(data)) { setSnapshot(data); setState("ready"); observeResearchSnapshot(data); }
          else { if(response.status===401||response.status===403)setSnapshot(null); setState("error"); }
        }
      } catch { if (!controller.signal.aborted) setState("error"); }
      finally { if (!controller.signal.aborted) inFlight.current=false; }
    }
    void load();
    const cooldown = window.setTimeout(() => setRefreshDisabled(false), MANUAL_REFRESH);
    const check=()=>{if(studioRefreshDue(Date.now(),lastRequested.current,document.visibilityState==="visible",inFlight.current))setRequestVersion(version=>version+1);};
    const refresh = window.setInterval(check, Math.min(60_000,AUTOMATIC_REFRESH));
    document.addEventListener("visibilitychange",check);
    return () => { controller.abort(); inFlight.current=false; window.clearTimeout(cooldown); window.clearInterval(refresh); document.removeEventListener("visibilitychange",check); };
  }, [requestVersion]);
  return <><StudioDashboardView paperMarket={paperMarket} quotes={quotes} snapshot={displayedSnapshot} riskStatus={(marketSessionOpen(new Date(risk.now))?"Automatic research refresh every 10 minutes":"Market closed · automatic research refresh paused")+" · "+risk.label+" · "+(!monitor.enabled?"News monitoring off":monitor.reading.state==="failed"?"News check unavailable":monitor.reading.checkedAt!==null?"News checked "+timestamp(new Date(monitor.reading.checkedAt).toISOString()):"Checking material news")} state={state} portfolio={portfolio} portfolioStatus={portfolioStatus} refreshDisabled={refreshDisabled || state === "loading" || state === "refreshing"} onRefresh={() => { if (!inFlight.current && Date.now() - lastRequested.current >= MANUAL_REFRESH) setRequestVersion(version => version + 1); }}/><LunaEventPanel peerVerification={snapshot?.peerVerification} checkedAt={monitor.reading.checkedAt} active={monitor.enabled&&monitor.reading.state==="ready"}/></>
}

