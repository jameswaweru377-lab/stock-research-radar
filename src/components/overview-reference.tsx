"use client";
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useCurrency } from "./currency";
import { useWatchlist } from "../lib/use-watchlist";
import { useSessionQuotes } from "./use-session-quotes";
import { useCloses } from "./use-closes";
import { useCompanyNames } from "./use-company-names";
import { TopStoryBody } from "./top-story-card";
import { SessionLine, isDay, sessionLine } from "./session-line";
import { TwoCities } from "./two-cities";
import { BusinessMap } from "./market-map";
import { StockTile } from "./stock-tile";
import { CompanyLogo } from "./company-logo";
import { AreaLine } from "./area-line";
import { useWhyScan, type WhyTag } from "./use-why-scan";
import { upcomingEvents, scheduleChecked } from "../lib/copilot/events";
import { businessKind, type BusinessKind } from "../lib/business-color";
import { shortCompanyName } from "../lib/market/company-name";
import type { MarketMapData } from "../lib/market/market-map";
import type { MarketListing } from "../lib/market/listing-browser";
import { strongButDownReason, type StrongButDownRow } from "../lib/market/strong-but-down";
import type { MarketBreadth } from "../lib/market/listing-snapshot";
import type { StudioSnapshot } from "../lib/studio/types";
import type { PaperSummary, TopRanked } from "./studio-dashboard";
import type { PaperMarketReading } from "./use-paper-session";
import type { Portfolio } from "../lib/paper-portfolio";
import styles from "./overview-reference.module.css";

type Session = MarketListing["session"];
const subscribe = (notify: () => void) => { const timer = window.setInterval(notify, 15000); return () => window.clearInterval(timer); };
const clock = () => Math.floor(Date.now() / 15000) * 15000;
const pct = (n: number | null | undefined) => n != null && Number.isFinite(n) ? (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%" : "Unavailable";
const tone = (n: number | null | undefined) => n == null || n === 0 ? "" : n > 0 ? "d-up" : "d-down";
const nairobi = (at: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", ...options }).format(new Date(at));
const time = (now: Date, timeZone: string) => new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);

/** One plain sentence about the market, using only figures we have. */
export function marketSentence(spy: Session, breadth: MarketBreadth | undefined) {
  const move = spy?.change, parts: string[] = [];
  if (move != null && Number.isFinite(move)) parts.push(`the S&P 500 ${move > 0 ? "rose" : move < 0 ? "fell" : "did not move"}${move ? " " + Math.abs(move).toFixed(2) + "%" : ""}`);
  if (breadth && breadth.advancing + breadth.declining > 0) parts.push(breadth.advancing === breadth.declining ? "as many stocks rose as fell" : `more stocks ${breadth.advancing > breadth.declining ? "rose than fell" : "fell than rose"}`);
  return parts.length ? "In the last full session, " + parts.join(", and ") + "." : "";
}

function Hero({ now, spy, breadth }: { now: Date; spy: Session; breadth?: MarketBreadth }) {
  const { text } = sessionLine(now), [headline, detail] = text.split(", ");
  return <section className={styles.hero} data-day={isDay(now, "Africa/Nairobi") || undefined} aria-label="Market hours">
    <div className={styles.heroText}>
      <h1 className="d-h1">{headline.replace(/\b00:00\b/, "midnight")}</h1>
      <p>It is {time(now, "Africa/Nairobi")} in Nairobi and {time(now, "America/New_York")} in New York{detail ? ", " + detail : ""}. {marketSentence(spy, breadth)}</p>
      <div className={styles.heroLine}><SessionLine now={now}/></div>
    </div>
    <div className={styles.heroScene}><TwoCities now={now}/></div>
  </section>;
}

function Benchmark({ symbol, label, session }: { symbol: string; label: string; session?: Session }) {
  const { format } = useCurrency();
  return <li><Link href={"/stocks/" + symbol} title="A fund that follows this index, not the index level itself">
    <span><b>{label}</b><small>{session ? symbol + " fund, " + format(session.close) : "Price unavailable"}</small></span>
    <span className={tone(session?.change)}>{session?.sparkline && session.sparkline.length > 1 && <AreaLine values={session.sparkline} height={40} fill={false} width={2.5} label={symbol + " last five sessions"}/>}</span>
    <strong className={tone(session?.change)}>{session ? pct(session.change) : "—"}</strong></Link></li>;
}

function Breadth({ breadth }: { breadth?: MarketBreadth }) {
  if (!breadth || !(breadth.advancing + breadth.declining)) return <div className="d-block d-note" data-kind="shop" data-soft>How many stocks rose and fell is not available yet.</div>;
  return <div className="d-block" data-kind="shop" data-soft>
    <h3 className={styles.breadthTitle}>{breadth.advancing.toLocaleString("en-US")} rising, {breadth.declining.toLocaleString("en-US")} falling</h3>
    <div className={styles.breadth} role="img" aria-label={`${breadth.advancing} rising, ${breadth.unchanged} unchanged, ${breadth.declining} falling on ${breadth.session}`}>
      {(["advancing", "unchanged", "declining"] as const).map(key => <i key={key} data-move={key} style={{ flexGrow: breadth[key] }}/>)}</div>
  </div>;
}

function Watchlist() {
  const symbols = useWatchlist(), shown = symbols.slice(0, 4), quotes = useSessionQuotes(shown), closes = useCloses(shown), companies = useCompanyNames(shown);
  return <section className="d-col" aria-labelledby="home-watchlist">
    <div className="d-between"><h2 id="home-watchlist" className="d-h2">Your watchlist</h2><Link className="d-link" href="/watchlist">{symbols.length > 4 ? `See all ${symbols.length}` : "Open watchlist"}</Link></div>
    {shown.length ? <div className={"d-row " + styles.tiles}>{shown.map(symbol => <StockTile key={symbol} symbol={symbol} name={companies[symbol]?.name} group={companies[symbol]?.sector ?? undefined} quote={quotes[symbol]} closes={closes[symbol]}/>)}</div>
      : <div className={"d-block " + styles.empty}><p>Save the stocks you want to follow and they will show here.</p><Link className="d-btn" href="/screener">Find a stock</Link></div>}
  </section>;
}

/** Stocks with a fresh headline or SEC filing, newest first. `sec` tags carry a date only, so they sort as that day. */
export const freshReasons = (tags: Record<string, WhyTag>) => Object.values(tags).filter(tag => tag.kind === "news" || tag.kind === "sec").sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")).slice(0, 6);
const reasonText = (tag: WhyTag) => tag.kind === "news" ? tag.detail.replace(/ \([^()]*UTC\).*$/, "") : tag.detail;
const none: string[] = [];
function Interesting() {
  const tags = freshReasons(useWhyScan(none, useWatchlist())), symbols = tags.map(tag => tag.symbol), quotes = useSessionQuotes(symbols), companies = useCompanyNames(symbols);
  if (!tags.length) return null;
  return <section className="d-col" aria-labelledby="home-interesting">
    <div className="d-between"><h2 id="home-interesting" className="d-h2">Interesting now</h2><Link className="d-link" href="/market-movers">See who jumped</Link></div>
    <ul className={styles.fresh}>{tags.map(tag => { const move = quotes[tag.symbol]?.changePercent, name = companies[tag.symbol]?.name; return <li key={tag.symbol} data-kind={businessKind(tag.symbol, companies[tag.symbol]?.sector)}><Link href={"/stocks/" + encodeURIComponent(tag.symbol)}>
      <span className={styles.freshTop}><CompanyLogo symbol={tag.symbol} size={40}/><b>{name ? shortCompanyName(name) : tag.symbol}</b>{move != null && Number.isFinite(move) && <strong className={tone(move)}>{pct(move)}</strong>}</span>
      <p>{reasonText(tag)}</p>
      <small>{tag.kind === "news" ? "News" : "Company filing"}{tag.at && ", " + nairobi(tag.at, tag.at.length > 10 ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : { day: "numeric", month: "short" })}</small></Link></li>; })}</ul>
    <p className="d-note">From your watchlist, the biggest companies and the top of Ranked. Something to read, not a reason to buy.</p>
  </section>;
}

function Practice({ portfolio, market, status, ledger }: { portfolio: PaperSummary | null; market?: PaperMarketReading; status?: string; ledger?: Portfolio | null }) {
  const { format } = useCurrency();
  const live = market?.display, equity = market ? live?.equityCents ?? null : portfolio?.equityCents ?? null, gain = market ? live?.gainCents ?? null : portfolio?.gainCents ?? null;
  const points = (portfolio?.history ?? []).map(point => point.value).filter(Number.isFinite), started = ledger?.events[0]?.at;
  const line = equity !== null && points.length ? [...points, equity / 100] : points;
  return <section className="d-col" aria-labelledby="home-practice">
    <div className="d-between"><h2 id="home-practice" className="d-h2">Your practice money</h2>{portfolio && <Link className="d-link" href="/portfolio">Open portfolio</Link>}</div>
    {portfolio ? <>
      <strong className={styles.money}>{equity === null ? "Waiting for prices" : format(equity / 100)}</strong>
      <p className={styles.gain}>{gain === null ? "Gain or loss unavailable" : <><b className={tone(gain)}>{gain > 0 ? "+" : ""}{format(gain / 100)}</b>{started && " since " + nairobi(started, { day: "numeric", month: "long" })}</>}</p>
      <div className={gain !== null && gain < 0 ? "d-down" : "d-up"}><AreaLine values={line} height={150} label="Practice portfolio value after each recorded trade"/></div>
      {live?.dayChangeCents != null && <p className="d-note">{market?.value?.sessionOpen ? "Today" : "Last session"}: {live.dayChangeCents > 0 ? "+" : ""}{format(live.dayChangeCents / 100)}</p>}
    </> : <div className="d-block" data-kind="good" data-soft><p className={styles.gain} style={{ marginBottom: 14 }}>{status === "empty" ? "Practise buying and selling with pretend cash. No real money is used." : status === "loading" ? "Reading the practice record saved in this browser." : "The practice record saved in this browser could not be read."}</p>{status === "empty" && <Link className="d-btn" href="/portfolio">Start with pretend cash</Link>}</div>}
  </section>;
}

const eventKind = (title: string): BusinessKind => /fed/i.test(title) ? "energy" : /jobs/i.test(title) ? "shop" : "media";
function ComingUp({ now }: { now: Date }) {
  const events = upcomingEvents("SPY", now).filter(event => Date.parse(event.at) >= now.valueOf()).slice(0, 3);
  return <section className="d-col" aria-labelledby="home-events">
    <div className="d-between"><h2 id="home-events" className="d-h2">Coming up</h2><Link className="d-link" href="/calendar">Calendar</Link></div>
    {events.length ? events.map(event => <a key={event.title + event.at} className="d-when" href={event.url} target="_blank" rel="noreferrer" title={`${event.source}. Official schedule checked ${scheduleChecked}`}>
      <time dateTime={event.at} data-kind={eventKind(event.title)}><b>{nairobi(event.at, { day: "numeric" })}</b>{nairobi(event.at, { month: "short" })}</time>
      <div><p>{event.title.replace(" (tentative)", "")}</p><p>{nairobi(event.at, { weekday: "long" })} at {nairobi(event.at, { hour: "2-digit", minute: "2-digit" })}{"tentative" in event && event.tentative ? ", not final" : ""}</p></div></a>)
      : <p className="d-note">No scheduled events in the next 45 days.</p>}
  </section>;
}

/** Top of the Strong but down list. A stock whose score is paused for a news check says so. */
function StrongDown({ rows, snapshot }: { rows: StrongButDownRow[]; snapshot: StudioSnapshot | null }) {
  if (!rows.length) return null;
  const paused = new Set(snapshot?.companies.filter(item => item.status === "under-review").map(item => item.symbol) ?? []);
  return <section className="d-col" aria-labelledby="home-strong-down">
    <div className="d-between"><h2 id="home-strong-down" className="d-h2">Strong but down</h2><Link className="d-link" href="/ranked?view=down">See the full list</Link></div>
    <ul className={styles.fresh}>{rows.slice(0, 5).map(row => <li key={row.symbol} data-kind={businessKind(row.symbol, row.sector ?? undefined)}><Link href={"/stocks/" + encodeURIComponent(row.symbol)}>
      <span className={styles.freshTop}><CompanyLogo symbol={row.symbol} size={40}/><b>{shortCompanyName(row.name)}</b><strong className="d-down">−{Math.round(-row.fromHigh * 100)}%</strong></span>
      <p>{strongButDownReason(row)}</p>
      {paused.has(row.symbol) && <small>News to check first: its score is paused</small>}</Link></li>)}</ul>
    <p className="d-note">Big, profitable companies trading well below their high of the past year. Something to research, not a signal to buy: a falling price can keep falling.</p>
  </section>;
}

function BestScores({ rows }: { rows: TopRanked[] }) {
  return <section className="d-col" aria-labelledby="home-ranked">
    <div className="d-between"><h2 id="home-ranked" className="d-h2">Best scores</h2><Link className="d-link" href="/ranked">Full ranking</Link></div>
    {rows.length ? <ol className={styles.scores}>{rows.slice(0, 5).map(row => <li key={row.symbol}><Link className="d-name" href={"/stocks/" + encodeURIComponent(row.symbol)}><CompanyLogo symbol={row.symbol} size={40}/><span><b>{row.name ? shortCompanyName(row.name) : row.symbol}</b><small>{row.symbol}</small></span></Link><strong>{row.score === undefined ? "—" : Math.round(row.score)}</strong></li>)}</ol>
      : <p className="d-note">The ranking is being prepared.</p>}
  </section>;
}

function Attention({ snapshot }: { snapshot: StudioSnapshot | null }) {
  const company = snapshot?.companies.find(item => item.status === "under-review") ?? snapshot?.companies.find(item => item.status === "insufficient");
  return <section className="d-block" data-kind={company ? businessKind(company.symbol, company.sector) : undefined} data-soft aria-labelledby="home-attention">
    <h2 id="home-attention" className="d-h2">Needs a look</h2>
    {company ? <><Link className="d-name" href={"/stocks/" + encodeURIComponent(company.symbol)}><CompanyLogo symbol={company.symbol} size={40}/><span><b>{shortCompanyName(company.name)}</b><small>{company.status === "under-review" ? "Under review" : "Not enough evidence yet"}</small></span></Link>
      <p>{company.cautions[0] ?? company.reasons[0] ?? "Check the company’s latest evidence."}</p></> : <p>Nothing needs checking right now.</p>}
  </section>;
}

function PracticeTrades({ ledger }: { ledger?: Portfolio | null }) {
  const { format } = useCurrency(), [open, setOpen] = useState(false);
  const fills = ledger?.events.filter(event => event.kind === "fill") ?? [];
  if (!fills.length) return null;
  return <details className={styles.trades} open={open} onToggle={event => setOpen(event.currentTarget.open)}><summary>Latest practice trades</summary>
    <ul>{fills.slice(-5).reverse().map((event, i) => event.kind === "fill" && <li key={i}>{event.order.side === "buy" ? "Bought" : "Sold"} {event.order.quantity} {event.order.symbol} at {format(event.order.priceCents / 100)}, {nairobi(event.at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</li>)}</ul></details>;
}

export function OverviewReference({ snapshot, portfolio, paperMarket, portfolioStatus, ledger, benchmarkClose, nasdaqClose, dowClose, russellClose, breadth, topRanked = [], strongDown = [], map = null, initialTime }: { strongDown?: StrongButDownRow[]; snapshot: StudioSnapshot | null; portfolio: PaperSummary | null; paperMarket?: PaperMarketReading; portfolioStatus?: string; ledger?: Portfolio | null; benchmarkClose?: Session; nasdaqClose?: Session; dowClose?: Session; russellClose?: Session; breadth?: MarketBreadth; topRanked?: TopRanked[]; map?: MarketMapData | null; initialTime: number }) {
  const now = new Date(useSyncExternalStore(subscribe, clock, () => initialTime));
  return <div className="d-stack" data-overview-reference>
    <Hero now={now} spy={benchmarkClose} breadth={breadth}/>
    <div className={styles.market}>
      <section className="d-col" aria-labelledby="home-market">
        <div className="d-between"><h2 id="home-market" className="d-h2">What is moving the market</h2><Link className="d-link" href="/market-analysis">Open markets</Link></div>
        <BusinessMap data={map}/>
        <p className="d-note">30 of the biggest US companies{benchmarkClose ? ", session of " + nairobi(benchmarkClose.date, { day: "numeric", month: "long" }) : ""}. Bigger blocks are worth more. Each kind of business keeps its color on every page.</p>
      </section>
      <section className="d-col" aria-labelledby="home-three">
        <h2 id="home-three" className="d-h2">The main US indexes</h2>
        <ul className={styles.benchmarks}><Benchmark symbol="SPY" label="S&P 500" session={benchmarkClose}/><Benchmark symbol="QQQ" label="Nasdaq 100" session={nasdaqClose}/><Benchmark symbol="DIA" label="Dow Jones" session={dowClose}/><Benchmark symbol="IWM" label="Russell 2000" session={russellClose}/></ul>
        <p className="d-note">Prices are for the funds that follow each index, not the index level itself. The day&apos;s change tracks the index closely.</p>
        <Breadth breadth={breadth}/>
      </section>
    </div>
    <Watchlist/>
    <Interesting/>
    <StrongDown rows={strongDown} snapshot={snapshot}/>
    <div className={styles.three}><div className="d-col"><Practice portfolio={portfolio} market={paperMarket} status={portfolioStatus} ledger={ledger}/><PracticeTrades ledger={ledger}/></div><ComingUp now={now}/><BestScores rows={topRanked}/></div>
    <div className={styles.two}>
      <section className="d-block" data-kind="tech" data-soft><TopStoryBody fallback={<p>No company headline right now. <Link className="d-link" href="/developments">See latest news</Link></p>}/></section>
      <Attention snapshot={snapshot}/>
    </div>
  </div>;
}
