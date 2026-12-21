"use client";
import Link from "next/link";
import { shortCompanyName } from "../lib/market/company-name";
import { RISING_TOP_COUNT, risingSessionMoves, type RisingMember } from "../lib/market/rising-session-moves";
import { marketSessionState } from "../lib/studio/market-session";
import { sessionDateLabel } from "../lib/research-workflow";
import { CompanyLogo } from "./company-logo";
import { useSessionQuoteReading } from "./use-session-quotes";
import styles from "./overview-reference.module.css";

const minute = 60_000;
const stamp = new Intl.DateTimeFormat("en-GB", {timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const feeds = {iex:"IEX",delayed_sip:"SIP (15 min delayed)",overnight:"Alpaca overnight"};
const phases = {regular:"Regular session", "pre-market":"Pre-market", "after-hours":"After hours", overnight:"Overnight", closed:"Market closed"};
const label = (percent:number) => percent < .005 ? "+<0.01%" : "+" + percent.toFixed(2) + "%";

export function RisingSessionCard({members, rankedSession, now}:{members:readonly RisingMember[];rankedSession?:string;now:Date}) {
  const symbols = marketSessionState(now) === "closed" ? [] : members.map(row => row.symbol);
  const reading = useSessionQuoteReading(symbols, minute);
  // Today’s time display is rounded to 15 seconds. A quote received since
  // that clock tick is already observable; later ticks still expire it.
  const observationNow = new Date(Math.max(now.valueOf(), reading.checkedAt));
  const {phase,session,covered,rows} = risingSessionMoves(members,reading.quotes,reading.snapshots,observationNow);
  const basis = phase === "after-hours" ? "vs the same day’s SIP close" : "vs the prior regular close";
  const listDate = rankedSession && (sessionDateLabel(rankedSession) ?? rankedSession);
  return <section className="d-col" aria-labelledby="home-rising-moves">
    <h2 id="home-rising-moves" className={`d-h2 ${styles.risingTitle}`}>Biggest gains among rising stocks</h2>
    <p className="sr-only">{phases[phase]}{session && ": " + (sessionDateLabel(session) ?? session)}. {covered} of {members.length} with current quotes, {basis}.</p>
    {!members.length ? <p className="d-note" role="status">The ranked list is unavailable.</p>
      : phase === "closed" ? <p className="d-note" role="status">No current-session moves while the market is closed.</p>
      : !covered ? <p className="d-note" role="status">{reading.checkedAt ? "No current-session quotes are available. Older quotes aren’t shown." : "Checking current-session quotes…"}</p>
      : <>
        {rows.length ? <ol className={styles.scores}>{rows.map(row => <li key={row.symbol}>
          <Link className="d-name" href={"/stocks/" + encodeURIComponent(row.symbol)} prefetch={false}><CompanyLogo symbol={row.symbol} size={30}/><span><b>{row.symbol}</b>{row.name !== row.symbol && <small>{shortCompanyName(row.name)}</small>}</span></Link>
          <strong className="d-up" title={feeds[row.feed] + " · " + stamp.format(new Date(row.asOf)) + " EAT" + (row.indicative ? " · Indicative quote" : "")}>{label(row.percent)}<time className="sr-only" dateTime={new Date(row.asOf).toISOString()}>, {feeds[row.feed]}, {stamp.format(new Date(row.asOf))} EAT{row.indicative && ", indicative"}</time></strong>
        </li>)}</ol> : <p className="d-note" role="status">No gains among the stocks with current quotes.</p>}
      </>}
    <Link className={`d-link ${styles.risingFooter}`} href="/ranked?view=rising" title={listDate ? "List dated " + listDate : undefined}>Ranked top {RISING_TOP_COUNT}</Link>
  </section>;
}
