"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoverSides } from "./market-movers";
import { useCurrency } from "./currency";
import { useWatchlist, useWatchlistStatus } from "../lib/use-watchlist";
import { sessionDateLabel, watchlistState } from "../lib/research-workflow";
import { dueResearchNotes } from "../lib/watch-research-notes";
import { useResearchNotes } from "./watch-research-notes";
import { useSessionQuoteReading } from "./use-session-quotes";
import { useDisplayQuoteReading } from "./use-display-quotes";
import { watchLeaders } from "../lib/watch-move-coverage";
import { useCloses } from "./use-closes";
import { useCompanyNames } from "./use-company-names";
import { TopStoryBody } from "./top-story-card";
import { SessionLine, isDay, sessionLine } from "./session-line";
import { SessionChip, SessionHint, SessionTimer } from "./session-countdown";
import { TwoCities } from "./two-cities";
import { WatchHeat, heatScale } from "./watch-heat";
import { CompanyLogo } from "./company-logo";
import { AreaLine } from "./area-line";
import { newsLine, useWhyScan, type WhyTag } from "./use-why-scan";
import { scheduleChecked } from "../lib/copilot/events";
import { newYorkDay, type CalendarItem } from "../lib/calendar/items";
import { ipoItems } from "../lib/market/ipo-list";
import type { FinnhubEvidence } from "../lib/studio/finnhub-evidence";
import { businessKind } from "../lib/business-color";
import { shortCompanyName } from "../lib/market/company-name";
import { pickAttention } from "../lib/studio/attention";
import type { MarketListing } from "../lib/market/listing-browser";
import { strongButDownReason, strongWindowReason, strongWindows, windowFalls, type StrongButDownRow, type StrongDayRow, type StrongWindowKey, type StrongWindowRow } from "../lib/market/strong-but-down";
import type { MarketBreadth } from "../lib/market/listing-snapshot";
import type { StudioSnapshot } from "../lib/studio/types";
import type { PaperSummary, TopRanked } from "./studio-dashboard";
import type { PaperMarketReading } from "./use-paper-session";
import type { Portfolio } from "../lib/paper-portfolio";
import { lastCompletedSipSession } from "../lib/studio/market-session";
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
  const { text } = sessionLine(now), [headline, detail] = text.split(", "), day = isDay(now, "Africa/Nairobi");
  // The writing sits straight on the Nairobi skyline, so its colour follows the Nairobi sky.
  return <section className={styles.hero} data-day={day || undefined} style={{ color: day ? "#13202b" : "#fff" }} aria-label="Market hours">
    <div className={styles.heroScene}><TwoCities now={now}/></div>
    <div className={styles.heroText}>
      <SessionChip now={now}/>
      <h1 className="d-h1">{headline.replace(/\b00:00\b/, "midnight")}</h1>
      <p>It is {time(now, "Africa/Nairobi")} in Nairobi and {time(now, "America/New_York")} in New York{detail ? ", " + detail : ""}.</p>
      <SessionTimer now={now}/>
      <div className={styles.heroLine}><SessionLine now={now}/></div>
      <SessionHint now={now}/>
      {marketSentence(spy, breadth) && <p className={styles.heroNote}>{marketSentence(spy, breadth)}</p>}
    </div>
  </section>;
}

function Watchlist() {
  const symbols = useWatchlist(), status=useWatchlistStatus(), reading = useSessionQuoteReading(symbols, undefined, true);
  const first = useDisplayQuoteReading(symbols.slice(0, 30)), second = useDisplayQuoteReading(symbols.slice(30, 40));
  // Same rules as the Watchlist page: a price left over from an earlier session is not today's move.
  const { moves: quotes, lost, gained } = watchLeaders(symbols, reading.quotes, { ...first.quotes, ...second.quotes }, new Date(reading.checkedAt || NaN));
  const moved = Object.keys(quotes);
  const shown = [...lost, ...gained], closes = useCloses(shown), companies = useCompanyNames(shown), tags = useWhyScan(shown, shown);
  const group = (title: string, list: string[], none: string) => <div className={styles.heatGroup}><h3>{title}</h3>
    {list.length ? <WatchHeat bySize scale={heatScale(shown.map(symbol => quotes[symbol]?.changePercent))} height={410} phoneHeight={410} width={640} stocks={list.map(symbol => ({ symbol, name: companies[symbol]?.name, group: companies[symbol]?.sector ?? undefined, quote: quotes[symbol], closes: closes[symbol], reason: null, label: newsLine(tags[symbol]) ? "News" : null, news: newsLine(tags[symbol]) ? { headline: newsLine(tags[symbol])!, at: tags[symbol]?.at ?? null } : undefined }))}/> : <p className="d-note">{none}</p>}</div>;
  return <section className="d-col" aria-labelledby="home-watchlist">
    <div className="d-between"><h2 id="home-watchlist" className="d-h2">Your watchlist</h2><Link className="d-link" href="/watchlist">{symbols.length > 8 ? `See all ${symbols.length}` : "Open watchlist"}</Link></div>
    {symbols.length ? (moved.length ? <div className={styles.heatPair}>{group("Lost most", lost, "No losses among the stocks with prices available.")}{group("Gained most", gained, "No gains among the stocks with prices available.")}</div> : <p className="d-note" role="status">No saved-stock price changes available yet.</p>)
      : <div className={"d-block " + styles.empty}><p role="status">{watchlistState(status,0)}</p>{status==="ready"&&<Link className="d-btn" href="/screener">Find a stock</Link>}</div>}
  </section>;
}

/** Stocks with a fresh headline or SEC filing, newest first. `sec` tags carry a date only, so they sort as that day. */
export const freshReasons = (tags: Record<string, WhyTag>) => Object.values(tags).filter(tag => tag.kind === "news" || tag.kind === "sec").sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")).slice(0, 6);
const reasonText = (tag: WhyTag) => tag.kind === "news" ? tag.detail.replace(/ \([^()]*UTC\).*$/, "") : tag.detail;
const none: string[] = [];
function Interesting() {
  const tags = freshReasons(useWhyScan(none, useWatchlist())), symbols = tags.map(tag => tag.symbol), reading = useSessionQuoteReading(symbols, undefined, true), companies = useCompanyNames(symbols);
  const quotes = watchLeaders(symbols, reading.quotes, {}, new Date(reading.checkedAt || NaN)).moves;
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

const tileDay = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(new Date(day + "T12:00:00Z"));
/** Upcoming IPOs from the same list the Calendar page shows, read once in the browser. */
function useIpoItems(today: string) {
  const [items, setItems] = useState<CalendarItem[]>([]);
  useEffect(() => {
    let live = true;
    // AAPL is only a placeholder: the IPO calendar is market-wide and the route needs a symbol.
    fetch("/api/account/research/finnhub-evidence?symbol=AAPL&group=ipos", { credentials: "same-origin" }).then(r => r.ok ? r.json() : null).then(j => {
      const ev = (j?.evidence as FinnhubEvidence[] | undefined)?.[0];
      if (live && ev && ["ok", "partial"].includes(ev.status)) setItems(ipoItems(ev.rows, today).filter(i => i.upcoming).map(i => ({ day: i.date, title: i.name, detail: "Starts trading" + (i.exchange ? " on " + i.exchange : "") + (i.status && i.status !== "priced" ? ", " + i.status : ""), kind: "media", type: "ipo", href: "/calendar" })));
    }).catch(() => {});
    return () => { live = false; };
  }, [today]);
  return items;
}
/** The Calendar page's next dates: economy releases, market holidays, company results and IPOs, soonest first. */
function ComingUp({ now, items: first, complete }: { now: Date; items: CalendarItem[]; complete: boolean }) {
  const today = newYorkDay(now), ipos = useIpoItems(today), [late, setLate] = useState<CalendarItem[] | null>(null), items = late ?? first;
  // Load the company calendar only after the initial official-calendar render.
  useEffect(() => {
    if (complete) return;
    const controller=new AbortController();
    fetch("/api/calendar/coming-up", { credentials: "same-origin", cache:"no-store", signal:controller.signal }).then(r => r.ok ? r.json() : null).then(j => { if (!controller.signal.aborted && j?.complete && Array.isArray(j.items)) setLate(j.items); }).catch(() => {});
    return () => controller.abort();
  }, [complete]);
  const events = [...items, ...ipos].filter(item => item.day >= today && (!item.at || Date.parse(item.at) >= now.valueOf())).sort((a, b) => a.day.localeCompare(b.day)).slice(0, 3);
  // The results calendar often gives only the ticker, so show the company's name where we know it.
  const companies = useCompanyNames(events.flatMap(event => event.symbol ? [event.symbol] : []));
  const title = (event: CalendarItem) => event.symbol && event.title === event.symbol && companies[event.symbol]?.name ? shortCompanyName(companies[event.symbol]!.name!) : event.title;
  return <section className="d-col" aria-labelledby="home-events">
    <div className="d-between"><h2 id="home-events" className="d-h2">Coming up</h2><Link className="d-link" href="/calendar">Calendar</Link></div>
    {events.length ? events.map(event => { const body = <>
      <time dateTime={event.day} data-kind={event.kind}><b>{tileDay(event.day, { day: "numeric" })}</b>{tileDay(event.day, { month: "short" })}</time>
      <div><p>{title(event)}</p><p>{event.day === today ? "Today" : tileDay(event.day, { weekday: "long" })}{event.type === "economy" ? " at " : ", "}{event.detail}</p></div></>;
      const key = event.type + event.title + event.day;
      return event.href?.startsWith("/") ? <Link key={key} className="d-when" href={event.href} prefetch={false}>{body}</Link>
        : event.href ? <a key={key} className="d-when" href={event.href} target="_blank" rel="noreferrer" title={`Official schedule checked ${scheduleChecked}`}>{body}</a>
        : <div key={key} className="d-when">{body}</div>; })
      : <p className="d-note">Nothing is on the calendar for the next 45 days.</p>}
    {events.some(event => event.type === "company") && <p className="d-note">Results dates are estimates until the company confirms them.</p>}
  </section>;
}

/** Use only the saved observation date, never the fetch time or the current date. */
function strongSessionNote(session: string | null | undefined, now: Date) {
  const expected = lastCompletedSipSession(now);
  const stamp = session && /^\d{4}-\d{2}-\d{2}$/.test(session) ? new Date(session + "T12:00:00Z") : null;
  const date = session && stamp && Number.isFinite(stamp.valueOf()) && stamp.toISOString().slice(0, 10) === session
    && (!expected || session <= expected) ? session : null;
  if (!date) return {date:null, text:"Session date unavailable. Results are not shown until the date can be verified."};
  const label = sessionDateLabel(date);
  if (!expected) return {date, text:"Close of " + label + ". Latest session could not be verified."};
  if (date !== expected) return {date, text:"Showing older data. Close of " + label + ". Latest completed session: " + sessionDateLabel(expected) + "."};
  return {date, text:"Close of " + label + "."};
}

/** The five strongest rises and falls from the session identified by the saved file. */
export function StrongStairs({ day, session, now }: { day?: { up: StrongDayRow[]; down: StrongDayRow[] }; session?: string | null; now: Date }) {
  const router = useRouter();
  if (!day) return null;
  const {date, text} = strongSessionNote(session, now);
  const asMovers = (list: StrongDayRow[]) => list.map(row => ({ symbol: row.symbol, name: row.name, exchange: "", price: row.price, change: 0, percentChange: row.percentChange, volume: 0, turnover: null, splitAdjusted: false }));
  return <section className="d-col" aria-labelledby="home-strong-stairs">
    <div className="d-between"><h2 id="home-strong-stairs" className="d-h2">Strong companies: who fell, who rose</h2><Link className="d-link" href="/ranked?view=down">Strong but down list</Link></div>
    <p className="d-note">{text}</p>
    {date && (day.up.length > 0 || day.down.length > 0) && <MoverSides gainers={asMovers(day.up)} losers={asMovers(day.down)} hideWhy limit={5} titles={["Fell most", "Rose most"]} onSelect={symbol => router.push("/stocks/" + encodeURIComponent(symbol))}/>}
    {date && !day.up.length && !day.down.length && <p className="d-note">No moves were available for this session.</p>}
    <p className="d-note">Big, profitable companies (worth $10B or more, sales not shrinking) that were scored on Ranked.</p>
  </section>;
}

function StrongDown({ rows, windows, snapshot, sessions, now }: { rows: StrongButDownRow[]; windows: StrongWindowRow[]; snapshot: StudioSnapshot | null; sessions?: {daily:string|null;high:string|null}; now:Date }) {
  const [view, setView] = useState<"high" | StrongWindowKey>("high");
  if (!rows.length && !windows.length) return null;
  const paused = new Set(snapshot?.companies.filter(item => item.status === "under-review").map(item => item.symbol) ?? []);
  const win = strongWindows.find(w => w.key === view);
  const {date, text} = strongSessionNote(win ? sessions?.daily : sessions?.high, now);
  const items = win
    ? windowFalls(windows, win.key).map(r => ({ symbol: r.symbol, name: r.name, sector: undefined, drop: Math.round(-r[win.key]! * 100), reason: strongWindowReason(r, win.key) }))
    : rows.slice(0, 5).map(r => ({ symbol: r.symbol, name: r.name, sector: r.sector ?? undefined, drop: Math.round(-r.fromHigh * 100), reason: strongButDownReason(r) }));
  return <section className="d-col" aria-labelledby="home-strong-down">
    <div className="d-between"><h2 id="home-strong-down" className="d-h2">{win ? "Strong companies that fell in the last " + win.label : "Strong but down"}</h2>
      <span><select className="control" aria-label="Measure the fall over" value={view} onChange={event => setView(event.target.value as "high" | StrongWindowKey)}>
        <option value="high">From 1-year high</option>{strongWindows.map(w => <option key={w.key} value={w.key}>Last {w.label}</option>)}
      </select> <Link className="d-link" href="/ranked?view=down">See the full list</Link></span></div>
    <p className="d-note">{text}</p>
    {date && (items.length ? <ul className={styles.fresh}>{items.map(row => <li key={row.symbol} data-kind={businessKind(row.symbol, row.sector)}><Link href={"/stocks/" + encodeURIComponent(row.symbol)}>
      <span className={styles.freshTop}><CompanyLogo symbol={row.symbol} size={40}/><b>{shortCompanyName(row.name)}</b><strong className="d-down">−{row.drop}%</strong></span>
      <p>{row.reason}</p>
      {paused.has(row.symbol) && <small>News to check first: its score is paused</small>}</Link></li>)}</ul>
       : <p className="d-note">{win ? "No strong company in this snapshot fell " + Math.round(win.minFall * 100) + "% or more over " + win.label + "." : "No strong company in this snapshot met the one-year-high rule."}</p>)}
    <p className="d-note">{win ? "Big, profitable companies (worth $10B or more, sales not shrinking) that fell at least " + Math.round(win.minFall * 100) + "% over " + win.label + ", measured to the last close. " : "Big, profitable companies trading well below their high of the past year. "}Something to research, not a signal to buy: a falling price can keep falling.</p>
  </section>;
}

/** Whole numbers, unless two shown scores would round the same: then one or two decimals; if they are truly equal, the place in the ranking. */
export function scoreLabels(scores: readonly (number | undefined)[]) {
  const known = scores.filter((v): v is number => v !== undefined);
  const show = (v: number, d: number) => d ? (Math.floor(v * 10 ** d) / 10 ** d).toFixed(d) : String(Math.round(v));
  const digits = [0, 1, 2].find(d => new Set(known.map(v => show(v, d))).size === known.length);
  // Truly equal scores: show the place in the ranking instead (the ranking breaks ties by its own rules).
  if (digits === undefined) return scores.map((v, i) => v === undefined ? "—" : Math.round(v) + " · #" + (i + 1));
  return scores.map(v => v === undefined ? "—" : show(v, digits));
}
export function BestScores({ rows }: { rows: TopRanked[] }) {
  const labels = scoreLabels(rows.slice(0, 5).map(row => row.score));
  return <section className="d-col" aria-labelledby="home-ranked">
    <div className="d-between"><h2 id="home-ranked" className="d-h2">Highest research scores</h2><Link className="d-link" href="/ranked?view=companies">Full ranking</Link></div>
    {rows.length ? <><p className="d-note">Monthly ranking · {sessionDateLabel(rows[0].snapshotDate)??"Snapshot date unavailable"}. A score is a research comparison, not a forecast.</p><ol className={styles.scores}>{rows.slice(0, 5).map((row, i) => <li key={row.symbol}><Link className="d-name" href={"/stocks/" + encodeURIComponent(row.symbol)}><CompanyLogo symbol={row.symbol} size={40}/><span><b>{row.name ? shortCompanyName(row.name) : row.symbol}</b><small>{row.symbol}{row.factor?<> · {row.factor}</>:null}</small></span></Link><strong>{labels[i]}</strong></li>)}</ol></>
      : <p className="d-note">The ranking is being prepared.</p>}
  </section>;
}

function Attention({ snapshot, now }: { snapshot: StudioSnapshot | null; now:Date }) {
  const {notes}=useResearchNotes(), symbols=useWatchlist();
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
  const due=dueResearchNotes(notes,symbols,today);
  const { company, others } = pickAttention(snapshot?.companies ?? []);
  return <section className="d-block" data-kind={company ? businessKind(company.symbol, company.sector) : undefined} data-soft aria-labelledby="home-attention">
    <h2 id="home-attention" className="d-h2">Needs a look</h2>
    {due.length>0&&<p><Link className="d-link" href={"/watchlist?research="+encodeURIComponent(due[0].symbol)+"#research-notes"}>{due.length===1?"Review your note for "+due[0].symbol:due.length+" saved research notes are due"}</Link></p>}
    {company ? <><Link className="d-name" href={"/stocks/" + encodeURIComponent(company.symbol)}><CompanyLogo symbol={company.symbol} size={40}/><span><b>{shortCompanyName(company.name)}</b><small>{company.status === "under-review" ? "Under review" : "Not enough evidence yet"}</small></span></Link>
      <p>{company.cautions[0] ?? company.reasons[0] ?? "Check the company’s latest evidence."}</p>
      {others > 0 && <p className="d-note">{others} more {others === 1 ? "company is" : "companies are"} under review. <Link className="d-link" href="/reports">See the latest report</Link></p>}</> : due.length===0 ? <p>{snapshot?"Nothing needs checking right now.":"Research checks not available yet."}</p> : null}
  </section>;
}

function PracticeTrades({ ledger }: { ledger?: Portfolio | null }) {
  const { format } = useCurrency(), [open, setOpen] = useState(false);
  const fills = ledger?.events.filter(event => event.kind === "fill") ?? [];
  if (!fills.length) return null;
  return <details className={styles.trades} open={open} onToggle={event => setOpen(event.currentTarget.open)}><summary>Latest practice trades</summary>
    <ul>{fills.slice(-5).reverse().map((event, i) => event.kind === "fill" && <li key={i}>{event.order.side === "buy" ? "Bought" : "Sold"} {event.order.quantity} {event.order.symbol} at {format(event.order.priceCents / 100)}, {nairobi(event.at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</li>)}</ul></details>;
}

export function OverviewReference({ snapshot, portfolio, paperMarket, portfolioStatus, ledger, benchmarkClose, breadth, topRanked = [], strongDown = [], strongWindows: windows = [], strongDay, strongSessions, comingUp = [], comingUpComplete = true, initialTime }: { comingUp?: CalendarItem[]; comingUpComplete?: boolean; strongSessions?: {daily:string|null;high:string|null}; strongWindows?: StrongWindowRow[]; strongDay?: { up: StrongDayRow[]; down: StrongDayRow[] }; strongDown?: StrongButDownRow[]; snapshot: StudioSnapshot | null; portfolio: PaperSummary | null; paperMarket?: PaperMarketReading; portfolioStatus?: string; ledger?: Portfolio | null; benchmarkClose?: Session; nasdaqClose?: Session; dowClose?: Session; russellClose?: Session; breadth?: MarketBreadth; topRanked?: TopRanked[]; initialTime: number }) {
  const now = new Date(useSyncExternalStore(subscribe, clock, () => initialTime));
  return <div className="d-stack" data-overview-reference>
    <Hero now={now} spy={benchmarkClose} breadth={breadth}/>
    <StrongStairs day={strongDay} session={strongSessions?.daily} now={now}/>
    <Watchlist/>
    <Interesting/>
    <StrongDown rows={strongDown} windows={windows} snapshot={snapshot} sessions={strongSessions} now={now}/>
    <div className={styles.three}><div className="d-col"><Practice portfolio={portfolio} market={paperMarket} status={portfolioStatus} ledger={ledger}/><PracticeTrades ledger={ledger}/></div><ComingUp now={now} items={comingUp} complete={comingUpComplete}/><BestScores rows={topRanked}/></div>
    <div className={styles.two}>
      <section className="d-block" data-kind="tech" data-soft><TopStoryBody fallback={<p>No company headline right now. <Link className="d-link" href="/developments">See latest news</Link></p>}/></section>
      <Attention snapshot={snapshot} now={now}/>
    </div>
  </div>;
}
