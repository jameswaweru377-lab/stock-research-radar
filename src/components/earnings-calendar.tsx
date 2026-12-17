import Link from "next/link";
import { CompanyLogo } from "./company-logo";
import { CalendarMonth, type CalendarItem } from "./calendar-month";
import { businessKind } from "../lib/business-color";
import { macroEvents } from "../lib/copilot/events";
import { shortCompanyName } from "../lib/market/company-name";
import { marketHolidays } from "../lib/studio/market-session";
import { calendarWindow, officialCalendar, selectCalendar, selectOfficialCalendar, type CalendarFilter, type EarningsCalendar } from "../lib/calendar/earnings";

function dateLabel(value: string): string {
  // Preserve date-only provider values. They have no provider release time.
  return new Date(value + "T00:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
}
function officialTime(value: string): [string, string] {
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", ...options }).format(new Date(value));
  return [part({ weekday: "long", day: "numeric", month: "long" }), part({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" })];
}
function pagingUrl(filter: CalendarFilter, page: number): string {
  const params = new URLSearchParams({ q: filter.query, horizon: filter.horizon, page: String(page) });
  return "/calendar?" + params.toString();
}

export function EarningsCalendarPanel({ calendar, filter, now }: { calendar: EarningsCalendar; filter: CalendarFilter; now: Date }) {
  const official = selectOfficialCalendar(filter, now);
  const officialCount = officialCalendar(now).length;
  const results = selectCalendar(calendar.rows, filter, now, [...new Set(calendar.rows.map(row=>row.symbol))]);
  const nyDay = new Intl.DateTimeFormat("en-CA", { timeZone:"America/New_York", year:"numeric", month:"2-digit", day:"2-digit" });
  const today = nyDay.format(now), end = calendarWindow(now).end, expected = [...results.rows];
  for (let page = results.page === 1 ? 2 : 1; page <= results.pageCount; page++) if (page !== results.page) expected.push(...selectCalendar(calendar.rows, { ...filter, page }, now, [...new Set(calendar.rows.map(row=>row.symbol))]).rows);
  const clock = (at: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at)) + (new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi" }).format(new Date(at)) > nyDay.format(new Date(at)) ? " next day" : "");
  const query = filter.query.toLowerCase();
  const items: CalendarItem[] = [
    ...(query ? [] : marketHolidays.map(({ date, name }): CalendarItem => ({ day: date, title: "Market closed", detail: name, kind: "rest", type: "closed" }))),
    ...(query ? [] : macroEvents.map((event): CalendarItem => ({ day: nyDay.format(new Date(event.at)), title: event.title.replace(" (tentative)", "").replace("US inflation (CPI)", "US inflation"), detail: clock(event.at) + (event.tentative ? ", not final" : ""), kind: /fed/i.test(event.title) ? "energy" : /jobs/i.test(event.title) ? "shop" : "media", type: "economy", href: event.url }))),
    ...official.map((event): CalendarItem => ({ day: nyDay.format(new Date(event.scheduledAt)), title: event.symbol, detail: event.kind + ", " + clock(event.scheduledAt), kind: businessKind(event.symbol), type: "company", symbol: event.symbol, href: "/stocks/" + event.symbol })),
    ...expected.filter(row => !official.some(event => event.symbol === row.symbol && nyDay.format(new Date(event.scheduledAt)) === row.reportDate)).map((row): CalendarItem => ({ day: row.reportDate, title: shortCompanyName(row.name), detail: "Results expected", kind: businessKind(row.symbol), type: "company", symbol: row.symbol, href: "/stocks/" + row.symbol })),
  ].filter(item => item.day <= end).sort((a, b) => a.day.localeCompare(b.day));
  return (
    <div className="d-stack">
      <CalendarMonth items={items} today={today} lastMonth={end.slice(0, 7)}/>
      <section aria-label="Calendar filters" className="d-col"><h2 className="d-h2">Look up a company</h2>
        <form action="/calendar" method="get" className="cal-filter">
          <label htmlFor="calendar-q" className="d-field">Search company or ticker<input id="calendar-q" name="q" type="search" maxLength={80} placeholder="e.g. ANF or JPM" defaultValue={filter.query}/></label>
          <label htmlFor="calendar-horizon" className="d-field">How far ahead<select id="calendar-horizon" name="horizon" defaultValue={filter.horizon}><option value="7">Next 7 days</option><option value="30">Next 30 days</option><option value="all">Next 3 months</option></select></label>
          <button className="d-btn" type="submit">Search</button><Link className="d-btn" data-soft href="/calendar" prefetch={false}>Clear</Link>
        </form>
      </section>
      <section className="d-col" aria-labelledby="calendar-official">
        <div><h2 id="calendar-official" className="d-h2">Official issuer announcements</h2><p className="d-note">The company itself gave this date.</p></div>
        {official.length ? <ul className="cal-cards">{official.map(event => { const [date, at] = officialTime(event.scheduledAt); return <li key={event.symbol + event.scheduledAt} data-kind={businessKind(event.symbol)}>
          <div><CompanyLogo symbol={event.symbol} size={48}/><Link href={`/stocks/${event.symbol}`} prefetch={false}>{event.symbol}</Link><span>{event.kind}</span></div>
          <time dateTime={event.scheduledAt}><b>{date}</b>{at} in Nairobi</time>
          <h3>{event.title}</h3>
          <p><a href={event.url} target="_blank" rel="noopener noreferrer">Read the announcement<span className="sr-only"> (opens in new tab)</span></a><small>Manually verified <time dateTime={event.verifiedOn}>{dateLabel(event.verifiedOn)}</time></small></p></li>; })}</ul>
          : <p className="cal-empty">{officialCount ? "No currently verified announcements match these filters." : "No currently verified upcoming issuer announcements. This does not mean none are scheduled."}</p>}
        <details className="d-fold"><summary>How this list works</summary><p>We check each company’s own investor page by hand and link to it. A date leaves this list after seven days without a new check, or once its time has passed. Schedules can change, and this is not live or complete coverage.</p></details>
      </section>
      <section className="d-col" aria-labelledby="calendar-expected">
        <div><h2 id="calendar-expected" className="d-h2">Provider expected earnings</h2><p className="d-note">{calendar.status === "unavailable" ? "Unavailable right now." : `${results.matches} expected date${results.matches === 1 ? "" : "s"}. Not issuer-confirmed, so they can still move. Time unavailable.`}</p></div>
        {results.rows.length > 0 ? <>
          <ol className="cal-days">{[...Map.groupBy(results.rows, row => row.reportDate)].map(([reportDate, rows]) => <li key={reportDate} className="d-when">
            <time dateTime={reportDate} data-kind="media" title="Expected date">{dateLabel(reportDate).split(" ").slice(0, 2).map((part, index) => index ? part : <b key={part}>{part}</b>)}</time>
            <ul>{rows.map(row => <li key={row.symbol + row.fiscalDateEnding}><Link href={`/stocks/${row.symbol}`} prefetch={false} title={row.fiscalDateEnding ? "For the period ending " + dateLabel(row.fiscalDateEnding) : "Period unavailable"}><CompanyLogo symbol={row.symbol} size={32}/><span><b>{shortCompanyName(row.name)}</b><small>{row.symbol}</small></span></Link></li>)}</ul></li>)}</ol>
          {results.pageCount > 1 && <nav aria-label="Calendar result pages" className="flex flex-wrap items-center gap-2">
            {results.page > 1 && <Link className="control" href={pagingUrl(filter, results.page - 1)} prefetch={false}>Previous</Link>}
            <span className="muted text-sm">Page {results.page} of {results.pageCount}</span>
            {results.page < results.pageCount && <Link className="control" href={pagingUrl(filter, results.page + 1)} prefetch={false}>Next</Link>}
          </nav>}
        </> : <p className="cal-empty">{calendar.status === "unavailable" ? "Provider dates unavailable. No expected dates were inferred." : "No matching validated dates for these filters. Other events may still be scheduled."}</p>}
        <details className="d-fold"><summary>Where these dates come from</summary>
          <p>{calendar.reason}</p>
          <p>Source: <a href={calendar.sourceUrl} target="_blank" rel="noopener noreferrer">{calendar.source}</a>. {calendar.retrievedAt ? <>Retrieved <time dateTime={calendar.retrievedAt}>{calendar.retrievedAt.slice(0, 16).replace("T", " ")} UTC</time>.</> : "No validated retrieval timestamp."} Optional licensed provider, checked when you open the page and shared for the day. This is not full-market coverage.</p>
          <p>The feed does not say the release time or check the exchange. It covers our research list and the daily discovery group, matched by ticker only. If two dates disagree, trust the company’s own page.</p>
          {calendar.window && <p>Dates from <time dateTime={calendar.window.start}>{dateLabel(calendar.window.start)}</time> to <time dateTime={calendar.window.end}>{dateLabel(calendar.window.end)}</time>.</p>}
          {calendar.coverage && <p>{calendar.coverage.validatedRows} of {calendar.coverage.sourceRows} provider rows passed our checks; {calendar.coverage.rejectedRows} rejected, {calendar.coverage.duplicateRows} duplicates. {calendar.coverage.researchRows} were on the research list.{calendar.status === "partial" && " Partial coverage."}</p>}
        </details>
      </section>
      <p className="muted text-xs">Calendar evidence does not alter rankings automatically. Review material announcements and the underlying financial and market evidence before making any investment decision.</p>
    </div>
  );
}
