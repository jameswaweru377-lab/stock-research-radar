"use client";
import Link from "next/link";
import { shortCompanyName } from "../lib/market/company-name";
import { RISING_TOP_COUNT, risingSessionMoves, type RisingMember } from "../lib/market/rising-session-moves";
import { marketSessionState } from "../lib/studio/market-session";
import { sessionDateLabel } from "../lib/research-workflow";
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
  const latest = rows.reduce((max,v) => Date.parse(v.asOf) > max ? Date.parse(v.asOf) : max, -Infinity);
  const source = [...new Set(rows.map(r => feeds[r.feed]))].join(" / ");
  const basis = phase === "after-hours" ? "vs the same day’s SIP close" : "vs the prior regular close";
  return <section className="d-col" aria-labelledby="home-rising-moves">
    <div className="d-between"><h2 id="home-rising-moves" className="d-h2">Biggest gains among rising stocks</h2><Link className="d-link" href="/ranked?view=rising">Rising steadily</Link></div>
    <p className="d-note">Ranked top {RISING_TOP_COUNT} · {phases[phase]}{source && " · " + source}</p>
    {!members.length ? <p className="d-note" role="status">The Rising steadily list is unavailable.</p>
      : phase === "closed" ? <p className="d-note" role="status">No current-session moves while the market is closed.</p>
      : !covered ? <p className="d-note" role="status">{reading.checkedAt ? "No current-session quotes are available. Older quotes aren’t shown." : "Checking current-session quotes…"}</p>
      : <>
        {rows.length ? <ol className={styles.scores}>{rows.map(row => <li key={row.symbol}>
          <Link className="d-name" href={"/stocks/" + encodeURIComponent(row.symbol)} prefetch={false}><span><b>{row.symbol}</b>{row.name !== row.symbol && <small>{shortCompanyName(row.name)}</small>}</span></Link>
          <strong className="d-up" title={feeds[row.feed] + " · " + stamp.format(new Date(row.asOf)) + " EAT" + (row.indicative ? " · Indicative quote" : "")}>{label(row.percent)}<span className="sr-only">, {feeds[row.feed]}{row.indicative && ", indicative"}</span></strong>
        </li>)}</ol> : <p className="d-note" role="status">No gains among the stocks with current quotes.</p>}
      </>}
    {(rankedSession || session || covered > 0) && <details className="d-note">
      <summary className="cursor-pointer">Quote details</summary>
      <p>{rankedSession && <>List dated {sessionDateLabel(rankedSession) ?? rankedSession}. </>}{session && <>Trading session: {sessionDateLabel(session) ?? session}. </>}{covered} of {members.length} with current quotes, {basis}.{rows.length > 0 && <> Latest shown <time dateTime={new Date(latest).toISOString()}>{stamp.format(latest)} EAT</time>.{rows.some(row => row.indicative) && " Some moves use indicative quotes."}</>}</p>
    </details>}
  </section>;
}
