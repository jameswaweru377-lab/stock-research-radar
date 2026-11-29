"use client";

import Link from "next/link";
import { useNewsMonitor } from "./news-monitor";
import { applyNewsMonitor } from "../lib/studio/news-monitor";
import { observeResearchSnapshot } from "../lib/studio/research-alerts";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ClosePoint, CompanyResearch, MarketResearch, NewsEvidence, NewsItem, PerformanceEvidence, StudioSnapshot } from "../lib/studio/types";
import { portfolioMetrics, portfolioStorageKey, readPortfolio, type Portfolio } from "../lib/paper-portfolio";
import styles from "./studio-dashboard.module.css";
import { chartPeriods, chartSeries, selectChartPeriod, chartReturn, type StockChartPeriod } from "../lib/studio/stock-chart";
import { MarketHeatmap, comparableMoves } from "./market-heatmap";
import { MarketGlobe } from "./market-globe";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const axisNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", timeZone: "UTC" });
const clock = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi", hour12: false });
const asDate = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value) : null;
const dayLabel = (value: string | null) => { const parsed = asDate(value); return parsed ? day.format(parsed) : "Unavailable"; };
const timestamp = (value: string | null) => { const parsed = asDate(value); return parsed ? `${clock.format(parsed)} EAT` : "Unavailable"; };
const price = (value: number | null) => value !== null && Number.isFinite(value) ? money.format(value) : "Unavailable";
const pct = (value: number | null) => value !== null && Number.isFinite(value) ? `${value > 0 ? "+" : ""}${value.toFixed(1)}%` : "Unavailable";
const tone = (value: number | null) => value === null || !Number.isFinite(value) ? "muted" : value > 0 ? "positive" : value < 0 ? "negative" : "neutral";
const MAX_RANKED = 4;
const MAX_NEWS = 3;
const AUTOMATIC_REFRESH = 5 * 60_000;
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
  const id = useId();
  const chart = evidence.status === "unavailable" ? null : chartGeometry(evidence.points, spark ? 120 : 620, spark ? 44 : 156);
  if (!chart) return <div className={spark ? styles.sparkEmpty : styles.chartEmpty} role="status"><span>{spark ? "Chart unavailable" : "No validated historical chart available"}</span></div>;
  const first = evidence.points[0], last = evidence.points[evidence.points.length - 1];
  const caption = `${evidence.symbol} split-adjusted daily closing price chart, ${dayLabel(first.date)} to ${dayLabel(last.date)}, USD. First close ${price(first.close)}, last close ${price(last.close)}.`;
  const lineTone = evidence.status === "stale" ? "muted" : last.close < first.close ? "negative" : "positive";
  if (spark) return <svg className={styles.spark} data-tone={lineTone} viewBox="0 0 120 46" preserveAspectRatio="none" role="img" aria-label={caption}><path d={chart.area} className={styles.sparkArea}/><path d={chart.line} className={styles.sparkLine} vectorEffect="non-scaling-stroke"/></svg>;
  const ticks = Array.from({length: 5}, (_, index) => chart.top - (chart.top - chart.bottom) * index / 4);
  const axisDates = [0, 1, 2, 3, 4, 5].map(index => chart.start + (chart.end - chart.start) * index / 5);
  return <svg className={styles.marketChart} role="img" aria-labelledby={`${id}-title`} viewBox="0 0 680 190" preserveAspectRatio="xMidYMid meet">
    <title id={`${id}-title`}>{caption}</title>
    <g transform="translate(52 7)">
      {ticks.map((tick, index) => <g key={index}><line x1="0" y1={index * 39} x2="620" y2={index * 39} className={styles.chartGrid}/><text x="-7" y={index * 39 + 4} textAnchor="end" className={styles.chartLabel}>{axisNumber.format(tick)}</text></g>)}
      <defs><linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity=".42"/><stop offset="100%" stopColor="var(--accent)" stopOpacity=".02"/></linearGradient></defs><path d={chart.area} fill={`url(#${id}-fill)`}/>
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
function ResearchSummary({ snapshot, state }: { snapshot: StudioSnapshot | null; state: StudioState }) {
  const { ranked, attention } = sortResearchEvidence(snapshot?.companies ?? []);
  const reviews = attention.filter(company => company.status === "under-review").length;
  const unavailable = attention.length - reviews;
  return <section className={`${styles.panel} ${styles.summary}`} aria-labelledby="studio-summary">
    <SectionTitle id="studio-summary" icon="report">Your research summary</SectionTitle>
    <p className={styles.summaryText}>{snapshot?.summary ?? (state === "error" ? "Research data unavailable. Reconnect or try refreshing to obtain current evidence." : "Gathering market prices, company financials and latest developments.")}</p>
    <div className={styles.summaryChips}>
      <Chip kind={ranked.length ? "positive" : "neutral"}><Icon name="check" size={13}/>{snapshot ? `${ranked.length} scored` : "Awaiting evidence"}</Chip>
      <Chip kind={reviews ? "caution" : "neutral"}><Icon name="alert" size={13}/>{snapshot ? `${reviews} under review` : "Review pending"}</Chip>
      <Chip kind={unavailable ? "info" : "neutral"}><Icon name="info" size={13}/>{snapshot ? `${unavailable} incomplete` : "No unverified rankings"}</Chip>
    </div>
    <div className={styles.globeWrap}><MarketGlobe/></div>
  </section>;
}
function MarketCard({ market, companies }: { market: MarketResearch | null; companies: CompanyResearch[] }) {
  const evidence = market?.performance;
  const [period, setPeriod] = useState<StockChartPeriod>("1m");
  const points = selectChartPeriod(chartSeries(evidence ?? null).points, period);
  const change = chartReturn(evidence ?? null, period);
  const regime = market?.regime ?? "Unavailable";
  const regimeTone = regime === "Bullish trend" ? "positive" : ["High volatility", "Crisis conditions", "Bearish trend"].includes(regime) ? "caution" : "neutral";
  return <section className={`${styles.panel} ${styles.market}`} aria-labelledby="studio-market">
    <div className={styles.marketTop}><div><div className={styles.marketHeading}><h2 id="studio-market">Market overview</h2><span>{market ? `${market.benchmark} · US market tracker` : "SPY · US market tracker"}</span></div>
      <div className={styles.marketMetrics}><strong>{market?.benchmark ?? "SPY"} {price(evidence?.latestClose ?? null)}</strong><span data-tone={tone(change)}>{pct(change)}<small> {period.toUpperCase()}</small></span></div></div>
      <Chip kind={regimeTone}><Icon name="trend" size={13}/>{regime}</Chip></div>
    <div className={styles.periods} role="group" aria-label="Market chart period">{chartPeriods.map(item => <button key={item.key} type="button" aria-pressed={period === item.key} title={item.name} onClick={() => setPeriod(item.key)}>{item.label}</button>)}</div>
    {evidence ? <PerformanceChart evidence={{...evidence, points}}/> : <div className={styles.chartEmpty}>Historical market evidence unavailable</div>}
    <p className={styles.marketFoot}>{market?.summary ?? "Market classification requires validated historical data."} {evidence?.status === "stale" && " Historical data is stale."}</p>
    <p className={styles.provenance}>{evidence ? `${evidence.source} · Price close ${dayLabel(evidence.asOf)} · Split-adjusted, excludes dividends` : "SPY tracks a broad group of large US companies, not the entire market."}</p>
    <MarketHeatmap companies={companies} benchmark={evidence ?? null}/>
  </section>;
}
function ResearchRow({ company, ranked }: { company: CompanyResearch; ranked: boolean }) {
  const { fundamentals: f, performance: p } = company;
  const healthTone = f.financialHealth === "Strong" || f.financialHealth === "Healthy" ? "positive" : f.financialHealth === "Weak" ? "negative" : f.financialHealth === "Mixed" ? "caution" : "neutral";
  const valuationTone = f.valuation === "Higher multiple" ? "caution" : f.valuation === "Unassessed" || f.valuation === "Not meaningful" ? "neutral" : "info";
  const status = ranked ? "Evidence assessed" : company.status === "under-review" ? "Under review" : "Evidence incomplete";
  return <article className={styles.researchRow} aria-label={`Research profile ${company.symbol}`}>
    <div className={styles.company}>
      <Link href={`/stocks/${company.symbol}`} className={styles.companyMark} data-color={company.sector === "Healthcare" ? "violet" : company.sector === "Energy" ? "slate" : company.sector === "Consumer discretionary" ? "cyan" : "blue"} aria-label={`Research ${company.symbol}`}><span>{company.symbol.slice(0, 1)}</span></Link>
      <div className={styles.companyName}><Link href={`/stocks/${company.symbol}`}>{company.name}</Link><p>{company.symbol} · {company.industry}</p><Chip kind={ranked ? "positive" : company.status === "under-review" ? "caution" : "neutral"}>{ranked && <Icon name="check" size={12}/>} {status}</Chip></div>
    </div>
    <div className={styles.performanceCell}><PerformanceChart evidence={p} spark/><div><span className={styles.returnValue} data-tone={p.status === "stale" ? "muted" : tone(p.returns["1y"])}>{pct(p.returns["1y"])}</span><span className={styles.returnLabel}>1Y price return</span><span className={styles.rowDate}>{p.status === "stale" ? "Stale" : p.asOf ? dayLabel(p.asOf) : "No close"}</span></div></div>
    <div className={styles.healthCell}><p>Financial health</p><Chip kind={healthTone}>{f.financialHealth}</Chip></div>
    <div className={styles.valuationCell}><p>Valuation</p><Chip kind={valuationTone}>{f.valuation}</Chip></div>
    <div className={styles.reasons}><h3>Evidence highlights</h3>{company.reasons.length ? <ul>{company.reasons.slice(0, 2).map((reason, index) => <li key={index}>{reason}</li>)}</ul> : <p>Not enough evidence to assess.</p>}</div>
    <div className={styles.cautions}><h3>Cautions</h3>{company.cautions.length ? <span title={company.cautions[0]} className={styles.cautionText}>{company.cautions[0]}</span> : <p>No flags supplied</p>}</div>
  </article>;
}
function Shortlist({ companies }: { companies: CompanyResearch[] }) {
  const { ranked, attention } = sortResearchEvidence(companies);
  const shown = ranked.length ? ranked.slice(0, MAX_RANKED) : attention.slice(0, MAX_RANKED);
  return <section className={styles.shortlist} aria-labelledby="studio-shortlist">
    <div className={styles.sectionHeading}><SectionTitle id="studio-shortlist" icon="target">Your research shortlist</SectionTitle><p>{ranked.length ? `${ranked.length} scored profiles from ${companies.length} tracked companies. Research rankings, not a recommendation.` : "No complete ranked comparison yet; unranked research evidence is shown below."}</p></div>
    {shown.length ? <div className={styles.researchRows}>{shown.map(company => <ResearchRow key={company.symbol} company={company} ranked={ranked.includes(company)}/>)}</div> : <div className={`${styles.panel} ${styles.shortlistEmpty}`}><Empty>Company research is not available yet. Open the research page to browse the covered universe.</Empty><More href="/screener">Open research</More></div>}
    <div className={styles.shortlistFoot}><span>Price history: Alpaca IEX · Financial evidence: SEC EDGAR · Review source dates on each profile.</span><More href="/screener">All companies</More></div>
  </section>;
}
const categoryNames: Record<NewsItem["category"], string> = { earnings: "Financials", leadership: "Leadership", regulatory: "Regulatory", corporate: "Business", market: "Market", other: "Developments" };
function publicationLink(url: string | null) {
  if (!url) return null;
  try { const link = new URL(url); return link.protocol === "https:" && !link.username && !link.password ? link.href : null; } catch { return null; }
}
function Developments({ news }: { news: NewsEvidence | null }) {
  return <section className={`${styles.panel} ${styles.news}`} aria-labelledby="studio-news">
    <SectionTitle id="studio-news" icon="news">Latest developments</SectionTitle>
    {news?.status === "ok" && news.items.length > 0 ? <ol className={styles.timeline}>
      {news.items.slice(0, MAX_NEWS).map(item => { const url = publicationLink(item.url); return <li key={item.id}><div className={styles.timelineMeta}><time dateTime={item.publishedAt}>{timestamp(item.publishedAt)}</time><Chip kind={item.material ? "caution" : "info"}>{categoryNames[item.category] ?? "News"}</Chip></div><h3>{url ? <a href={url} target="_blank" rel="noopener noreferrer">{item.headline}</a> : item.headline}</h3>{item.summary && <p className={styles.newsSummary}>{item.summary}</p>}<span className={styles.source}>{item.source}{item.symbols.length ? ` · ${item.symbols.join(", ")}` : ""}{item.unconfirmedSymbols?.length ? " · Unconfirmed issuer tag" : ""}</span></li>; })}
    </ol> : <Empty>{news?.status === "ok" ? "No relevant items returned in the latest monitored news window. This does not mean there are no material events." : news?.reason || "News feed unavailable. Current developments have not been verified."}</Empty>}
    <p className={styles.provenance}>{news?.source ?? "News source pending"} · {news?.retrievedAt ? "Checked " + timestamp(news.retrievedAt) : "Not yet checked"}. Coverage can be incomplete.</p>
    <div className={styles.newsLink}><More href="/developments">View all developments</More></div>
  </section>;
}
function NeedsAttention({ companies }: { companies: CompanyResearch[] }) {
  const { attention } = sortResearchEvidence(companies);
  const company = attention[0];
  return <section className={`${styles.panel} ${styles.attention}`} aria-labelledby="studio-attention">
    <div className={styles.attentionHead}><SectionTitle id="studio-attention" icon="alert" warning>Needs attention</SectionTitle>{attention.length > 1 && <span className={styles.source}>{attention.length} profiles</span>}</div>
    {company ? <div className={styles.attentionBody}>
      <div className={styles.attentionCompany}><Link href={`/stocks/${company.symbol}`} className={styles.companyMark} data-color="slate" aria-label={`Research ${company.symbol}`}>{company.symbol.slice(0, 1)}</Link><div><Link href={`/stocks/${company.symbol}`} className={styles.attentionName}>{company.name}</Link><p>{company.symbol} · {company.industry}</p></div><Chip kind={company.status === "under-review" ? "caution" : "neutral"}>{company.status === "under-review" ? "Under review" : "Incomplete"}</Chip></div>
      <div className={styles.attentionDetails}><div><PerformanceChart evidence={company.performance} spark/><strong data-tone={company.performance.status === "stale" ? "muted" : tone(company.performance.returns["1y"])}>{pct(company.performance.returns["1y"])}</strong><small>1Y price return{company.performance.status === "stale" ? " · Stale" : ""}</small></div><p><strong>Review: </strong>{company.cautions[0] ?? company.reasons[0] ?? "Not enough validated evidence to compute a research score."}</p></div>
      {attention.length > 1 && <More href="/screener">Review other companies</More>}
    </div> : <Empty>{companies.length ? "No review flags were identified in the available evidence. Continue to monitor for changes." : "Review data unavailable. No conclusion can be drawn about current risks."}</Empty>}
  </section>;
}
function ScoreComparison({ companies }: { companies: CompanyResearch[] }) {
  const { ranked } = sortResearchEvidence(companies);
  return <section className={`${styles.panel} ${styles.comparison}`} aria-labelledby="studio-comparison">
    <SectionTitle id="studio-comparison" icon="bars">How companies compare</SectionTitle>
    <p className={styles.description}>Overall research scores (0–100) based on available evidence, not investment probabilities.</p>
    {ranked.length ? <div className={styles.comparisonBody}><ol className={styles.scoreList}>{ranked.slice(0, 5).map(company => <li key={company.symbol}><Link href={`/stocks/${company.symbol}`} title={company.name}>{company.name}</Link><div className={styles.scoreTrack} role="img" aria-label={`${company.score} out of 100`}><span style={{ width: `${company.score}%` }}/></div><strong>{Math.round(company.score ?? 0)}</strong></li>)}</ol><aside className={styles.takeaway}><strong><Icon name="info" size={16}/>Takeaway</strong><p>{ranked.length} {ranked.length === 1 ? "company has" : "companies have"} a comparable research assessment. Review the underlying evidence and cautions before drawing conclusions.</p></aside></div> : <Empty>Not enough validated evidence to calculate a fair comparison. Review incomplete profiles instead.</Empty>}
  </section>;
}
function DailyReport({ snapshot, monitored = false }: { snapshot: StudioSnapshot | null; monitored?: boolean }) {
  return <section className={`${styles.panel} ${styles.report}`} aria-labelledby="studio-report">
    <SectionTitle id="studio-report" icon="report">Daily report</SectionTitle>
    {snapshot ? <><p className={styles.description}>{dayLabel(snapshot.generatedAt)} · {monitored ? "Monitor-adjusted overview (archive unchanged)" : snapshot.report.status === "ready" ? "Research update" : "Partial evidence"}</p><ul className={styles.reportList}>{snapshot.report.bullets.slice(0, 3).map((bullet, index) => <li key={index}>{bullet}</li>)}</ul><More href="/reports">Read research reports</More></> : <><Empty>A report will be generated when data is available. No results are inferred.</Empty><More href="/reports">Open research reports</More></>}
  </section>;
}
export type PaperSummary = { equityCents: number; gainCents: number; returnPercent: number; symbols: string[]; updatedAt: string; riskPaused: boolean };
export function summarizePaperPortfolio(portfolio: Portfolio): PaperSummary | null {
  const first = portfolio.events[0];
  if (!first || first.kind !== "start" || first.cashCents <= 0) return null;
  const metrics = portfolioMetrics(portfolio), gainCents = metrics.equityCents - first.cashCents;
  return { equityCents: metrics.equityCents, gainCents, returnPercent: gainCents / first.cashCents * 100, symbols: portfolio.positions.map(position => position.symbol), updatedAt: portfolio.events[portfolio.events.length-1].at, riskPaused: portfolio.killSwitch || portfolio.drawdownLatched };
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
    if (raw === paperLoading) return { summary: null, status: "loading" as const };
    if (raw === paperUnavailable) return { summary: null, status: "unavailable" as const };
    const result = readPortfolio({ getItem: () => raw, setItem: () => {} });
    return result.status === "ready" ? { summary: summarizePaperPortfolio(result.portfolio), status: "ready" as const } : { summary: null, status: result.status };
  }, [raw]);
}
function PortfolioCard({ portfolio, status }: { portfolio: PaperSummary | null; status?: string }) {
  return <section className={`${styles.panel} ${styles.portfolio}`} aria-labelledby="studio-portfolio">
    <SectionTitle id="studio-portfolio" icon="layers">Paper portfolio</SectionTitle>
    <p className={styles.description}>Hypothetical portfolio using your browser-local ledger and manual marks. No actual funds or trades.</p>
    {portfolio ? <><div className={styles.portfolioValues}><div><span>Portfolio value</span><strong>{price(portfolio.equityCents / 100)}</strong></div><div><span>Total return</span><strong data-tone={tone(portfolio.returnPercent)}>{pct(portfolio.returnPercent)}</strong></div><div><span>vs. start</span><strong data-tone={tone(portfolio.gainCents)}>{portfolio.gainCents > 0 ? "+" : ""}{price(portfolio.gainCents / 100)}</strong></div></div><p className={styles.holdings}><strong>Holdings ({portfolio.symbols.length})</strong><span>{portfolio.symbols.length ? portfolio.symbols.join(" · ") : "No positions held"}</span></p><p className={styles.provenance}>{portfolio.riskPaused ? "Risk controls active · New exposure may be paused. " : ""}Last ledger update {timestamp(portfolio.updatedAt)}.</p><More href="/portfolio">Open paper portfolio</More></> : <><div className={styles.portfolioEmpty}><Icon name="layers" size={23}/><div><strong>{status === "loading" ? "Checking local ledger" : status === "invalid" || status === "unavailable" ? "Local ledger unavailable" : "No paper portfolio yet"}</strong><p>{status === "loading" ? "Loading browser-local data." : status === "invalid" || status === "unavailable" ? "Stored data could not be verified." : "Initialize a virtual cash balance to track simulated research ideas."}</p></div></div><More href="/portfolio">Open paper portfolio</More></>}
  </section>;
}

function MarketTicker({ snapshot }: { snapshot: StudioSnapshot | null }) {
  const benchmark = snapshot?.market.performance ?? null;
  const moves = new Map(comparableMoves(snapshot?.companies ?? [], benchmark).map(move => [move.symbol, move.change]));
  const preferred = ["AAPL", "NVDA", "MSFT", "AMZN", "GOOGL", "META", "TSLA"];
  const companies = [...(snapshot?.companies ?? [])].sort((a,b) => (preferred.includes(a.symbol) ? preferred.indexOf(a.symbol) : 99) - (preferred.includes(b.symbol) ? preferred.indexOf(b.symbol) : 99) || a.symbol.localeCompare(b.symbol));
  return <nav className={styles.ticker} aria-label="Tracked stocks and daily closing returns"><span className={styles.tickerLabel}>US markets <small>{benchmark?.asOf ?? "Awaiting data"}</small></span>{companies.map(company => <Link key={company.symbol} href={`/stocks/${encodeURIComponent(company.symbol)}`} title={company.name}><strong>{company.symbol}</strong><span data-tone={tone(moves.get(company.symbol) ?? null)}>{pct(moves.get(company.symbol) ?? null)}</span></Link>)}</nav>;
}

type StudioState = "loading" | "ready" | "error" | "refreshing";
type DashboardViewProps = { snapshot: StudioSnapshot | null; state: StudioState; portfolio: PaperSummary | null; portfolioStatus?: string; onRefresh: () => void; refreshDisabled: boolean; monitored?: boolean };
export function StudioDashboardView({ snapshot, state, portfolio, portfolioStatus, onRefresh, refreshDisabled, monitored }: DashboardViewProps) {
  return <div className={styles.dashboard}>
    <MarketTicker snapshot={snapshot}/>
    <header className={styles.workspaceMeta}><div><h1>Research Studio</h1><span>US equities · Research only</span></div><div className={styles.workspaceStatus}><span className={styles.statusLabel} role="status" data-tone={state === "error" || (state === "ready" && snapshot?.report.status === "partial") ? "caution" : state === "ready" ? "positive" : "neutral"}><span aria-hidden="true"/>{state === "loading" ? "Gathering data…" : state === "refreshing" ? "Refreshing evidence…" : state === "error" ? "Research data unavailable" : snapshot?.report.status === "partial" ? "Partial evidence" : "Research snapshot ready"}</span>{snapshot && <time dateTime={snapshot.generatedAt}>Updated {timestamp(snapshot.generatedAt)}</time>}<button className={styles.refreshButton} type="button" aria-label="Refresh research snapshot" title={refreshDisabled ? "Refreshes are bounded to prevent excessive provider requests" : "Refresh evidence"} onClick={onRefresh} disabled={refreshDisabled}><Icon name="refresh" size={16}/><span>Refresh</span></button></div></header>
    <div className={styles.upperGrid}>
      <ResearchSummary snapshot={snapshot} state={state}/><MarketCard market={snapshot?.market ?? null} companies={snapshot?.companies ?? []}/>
      <aside className={styles.secondary}><Developments news={snapshot?.news ?? null}/><NeedsAttention companies={snapshot?.companies ?? []}/></aside>
    </div>
    <Shortlist companies={snapshot?.companies ?? []}/>
    <div className={styles.bottomGrid}><ScoreComparison companies={snapshot?.companies ?? []}/><DailyReport snapshot={snapshot} monitored={monitored}/><PortfolioCard portfolio={portfolio} status={portfolioStatus}/></div>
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
  const { summary: portfolio, status: portfolioStatus } = usePaperSummary();
  const monitor=useNewsMonitor();
  const displayedSnapshot=useMemo(()=>snapshot?applyNewsMonitor(snapshot,monitor.reading):null,[snapshot,monitor.reading]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      lastRequested.current = Date.now();
      setRefreshDisabled(true);
      setState(requestVersion === 0 ? "loading" : "refreshing");
      try {
        const response = await fetch("/api/studio", { signal: controller.signal, cache: "no-store" });
        const payload: unknown = response.ok ? await response.json() : null;
        const data = payload && typeof payload === "object" && "snapshot" in payload ? payload.snapshot : payload;
        if (!controller.signal.aborted) {
          if (isSnapshot(data)) { setSnapshot(data); setState("ready"); observeResearchSnapshot(data); }
          else { setSnapshot(null); setState("error"); }
        }
      } catch { if (!controller.signal.aborted) { setSnapshot(null); setState("error"); } }
    }
    void load();
    const cooldown = window.setTimeout(() => setRefreshDisabled(false), MANUAL_REFRESH);
    const refresh = window.setInterval(() => { if (document.visibilityState === "visible" && Date.now() - lastRequested.current >= AUTOMATIC_REFRESH) setRequestVersion(version => version + 1); }, AUTOMATIC_REFRESH);
    return () => { controller.abort(); window.clearTimeout(cooldown); window.clearInterval(refresh); };
  }, [requestVersion]);
  return <StudioDashboardView snapshot={displayedSnapshot} monitored={!!monitor.reading.news} state={state} portfolio={portfolio} portfolioStatus={portfolioStatus} refreshDisabled={refreshDisabled || state === "loading" || state === "refreshing"} onRefresh={() => { if (Date.now() - lastRequested.current >= MANUAL_REFRESH) setRequestVersion(version => version + 1); }}/>
}
