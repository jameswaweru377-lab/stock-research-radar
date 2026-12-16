"use client";
import Link from "next/link";
import { useState } from "react";
import type { BusinessKind } from "../lib/business-color";
import { useWatchlist } from "../lib/use-watchlist";

/** `day` is a New York calendar date; `time` is already in Nairobi time, or null when only the date is known. */
export type CalendarItem = { day: string; title: string; detail: string; kind: BusinessKind; type: "economy" | "closed" | "company"; symbol?: string; href?: string };
const utc = (day: string) => new Date(day + "T00:00:00Z"), iso = (date: Date) => date.toISOString().slice(0, 10);
const text = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(utc(day));
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
/** Monday-to-Friday cells that cover the month, including the neighbouring days of the first and last week. */
export function monthDays(month: string) {
  const first = utc(month + "-01"), start = new Date(first), cells: string[] = [];
  start.setUTCDate(1 - (first.getUTCDay() + 6) % 7);
  if (first.getUTCDay() === 6 || first.getUTCDay() === 0) start.setUTCDate(start.getUTCDate() + 7);
  for (const day = start; iso(day).slice(0, 7) <= month; day.setUTCDate(day.getUTCDate() + 1)) if (day.getUTCDay() % 6) cells.push(iso(day));
  while (cells.length % 5) { const next = utc(cells.at(-1)!); next.setUTCDate(next.getUTCDate() + 1); cells.push(iso(next)); }
  return cells;
}
const shift = (month: string, by: number) => { const date = utc(month + "-01"); date.setUTCMonth(date.getUTCMonth() + by); return iso(date).slice(0, 7); };
const Item = ({ item }: { item: CalendarItem }) => { const body = <><b>{item.title}</b><small>{item.detail}</small></>; return item.href?.startsWith("/") ? <Link href={item.href} prefetch={false}>{body}</Link> : item.href ? <a href={item.href} target="_blank" rel="noopener noreferrer">{body}</a> : <span>{body}</span>; };

export function CalendarMonth({ items, today, lastMonth }: { items: CalendarItem[]; today: string; lastMonth: string }) {
  const watchlist = useWatchlist(), firstMonth = today.slice(0, 7), [month, setMonth] = useState(firstMonth), [show, setShow] = useState<"all" | "mine" | "economy">("all");
  const shown = items.filter(item => item.type === "closed" || show === "all" || (show === "economy" ? item.type === "economy" : item.type === "company" && watchlist.includes(item.symbol!)));
  const mine = items.filter(item => item.type === "company" && item.day >= today && watchlist.includes(item.symbol!)).slice(0, 5);
  const next = items.find(item => item.type === "economy" && item.day >= today && /fed/i.test(item.title)) ?? items.find(item => item.type === "economy" && item.day >= today);
  return <>
    <section className="d-col" style={{ gap: 24 }} aria-label="Month">
      <div className="d-between" style={{ alignItems: "center" }}><div className="cal-title"><h1 className="d-h1">{text(month + "-01", { month: "long", year: "numeric" })}</h1>
        <button type="button" aria-label="Previous month" disabled={month <= firstMonth} onClick={() => setMonth(shift(month, -1))}>‹</button><button type="button" aria-label="Next month" disabled={month >= lastMonth} onClick={() => setMonth(shift(month, 1))}>›</button></div>
        <div className="d-tabs" role="group" aria-label="Show">{([["all", "Everything"], ["mine", "My stocks"], ["economy", "Economy"]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={show === value} onClick={() => setShow(value)}>{label}</button>)}</div></div>
      <div className="cal-grid"><div className="cal-week" aria-hidden="true">{weekdays.map(day => <span key={day}>{day}</span>)}</div>
        <ol>{monthDays(month).map(day => { const events = shown.filter(item => item.day === day), single = events.length === 1 ? events[0] : null; return <li key={day} data-out={day.slice(0, 7) !== month || undefined} data-today={day === today || undefined} data-empty={!events.length || undefined} data-kind={single?.kind}>
          <time dateTime={day}><span>{text(day, { weekday: "long" })}, </span>{Number(day.slice(8))}{day === today && <em>Today</em>}</time>
          {single ? <Item item={single}/> : events.length > 0 && <div className="cal-many">{events.slice(0, 3).map(item => <div key={item.title + item.detail} data-kind={item.kind}><Item item={item}/></div>)}{events.length > 3 && <small>and {events.length - 3} more in the list below</small>}</div>}</li>; })}</ol>
        {!shown.some(item => item.day.startsWith(month) && item.day >= today) && <p className="d-note cal-none">{show === "mine" ? "No dates known for your saved stocks this month." : "Nothing more is listed this month."}</p>}</div>
      <p className="d-note">Days follow New York, times are in Nairobi. An empty day does not prove that nothing is planned.</p>
    </section>
    <div className="cal-lower">
      {next ? <section className="d-block" data-kind="energy" aria-label="Next big event"><p>{text(next.day, { weekday: "long", day: "numeric", month: "long" })}, {next.detail}</p><h2>{/fed/i.test(next.title) ? "The Fed decides on interest rates" : next.title}</h2><p>Prices can swing around a release like this, in either direction. It is a reason to be careful, not a signal.</p>{next.href && <a className="d-btn" href={next.href} target="_blank" rel="noopener noreferrer">See the official date</a>}</section> : <p className="d-block d-note">No US economy dates are listed for the coming months.</p>}
      <section className="d-col" aria-labelledby="mine-next"><h2 id="mine-next" className="d-h2">Your stocks reporting next</h2>
        {mine.length ? mine.map(item => <Link key={item.symbol! + item.day + item.title} className="d-when" href={"/stocks/" + encodeURIComponent(item.symbol!)} prefetch={false}><time dateTime={item.day} data-kind={item.kind}><b>{Number(item.day.slice(8))}</b>{text(item.day, { month: "short" })}</time><div><p>{item.title}</p><p>{item.detail}</p></div></Link>) : <p className="d-note">{watchlist.length ? "No results dates are known yet for your saved stocks." : "Save some stocks to your watchlist to see when they report."}</p>}
        <p className="d-note">Dates are estimates until the company confirms them.</p></section>
    </div>
  </>;
}
