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
function officialTime(value: string): string {
  return new Intl.DateTimeFormat("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) + " EAT";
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
      <section className="d-block cal-list" aria-labelledby="calendar-official">
        <div className="cal-list-head">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="calendar-official" className="d-h2">Official issuer announcements</h2>
            <span className="badge" data-status={officialCount ? "ok" : "error"}>{officialCount ? `${officialCount} current verified event${officialCount === 1 ? "" : "s"}` : "Verification unavailable"}</span>
          </div>
          <p className="muted text-sm">Manually verified primary investor-relations links. Events expire from this list after seven days without a new verification or when the announced time has passed. Schedules can change. This is not live or comprehensive coverage.</p>
        </div>
        {official.length ? <ul className="divide-y divide-[var(--line)]">
          {official.map(event => (
            <li key={event.symbol + event.scheduledAt} className="space-y-2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/stocks/${event.symbol}`} prefetch={false} className="font-semibold underline"><CompanyLogo symbol={event.symbol} size={40}/> {event.symbol}</Link>
                <span className="badge" data-status="ok">Issuer announced</span>
                <span className="badge">{event.kind}</span>
              </div>
              <h3 className="font-semibold">{event.title}</h3>
              <p className="text-sm"><time dateTime={event.scheduledAt} title={event.scheduledAt}>{officialTime(event.scheduledAt)}</time> · {event.scheduledAt.replace("T", " ").slice(0, 16)} UTC</p>
              <p className="muted text-xs">Manually verified on <time dateTime={event.verifiedOn}>{event.verifiedOn}</time>.</p>
              <a href={event.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium underline">Read official announcement <span className="sr-only">(opens in new tab)</span></a>
            </li>
          ))}
        </ul> : <p className="muted p-4">{officialCount ? "No currently verified announcements match these filters." : "No currently verified upcoming issuer announcements. This does not mean none are scheduled."}</p>}
      </section>
      <section className="d-block cal-list" aria-labelledby="calendar-expected">
        <div className="cal-list-head">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="calendar-expected" className="d-h2">Provider expected earnings</h2>
            <span className="badge" data-status={calendar.status === "ok" ? "ok" : calendar.status === "partial" ? "delayed" : "error"}>
              {calendar.status === "ok" ? "Feed checked" : calendar.status === "partial" ? "Partial coverage" : "Unavailable"}
            </span>
          </div>
          <p className="text-sm">{calendar.reason}</p>
          <p className="muted text-xs">Source: <a className="underline" href={calendar.sourceUrl} target="_blank" rel="noopener noreferrer">{calendar.source}</a>.
            {" "}{calendar.retrievedAt ? <>Retrieved <time dateTime={calendar.retrievedAt}>{calendar.retrievedAt.slice(0, 16).replace("T", " ")} UTC</time>.</> : "No validated retrieval timestamp."} Optional licensed provider, checked on access with shared daily caching, not full-market coverage.</p>
          <p className="muted text-sm">Dates are expected, not issuer-confirmed, and may change. The feed does not verify listing venue or release time. Results cover the baseline research list and daily discovery cohort, matched by ticker only; check issuer investor-relations announcements before relying on a date. If dates disagree, check the issuer source.</p>
          {calendar.window && <p className="muted text-xs">Provider snapshot window: <time dateTime={calendar.window.start}>{calendar.window.start}</time> to <time dateTime={calendar.window.end}>{calendar.window.end}</time>.</p>}
          {calendar.coverage && <div className="flex flex-wrap gap-2">
            <span className="badge">{results.matches} matching date{results.matches === 1 ? "" : "s"}</span>
            <span className="badge">{calendar.coverage.researchRows} research-list dates at retrieval</span>
            <span className="badge">{calendar.coverage.validatedRows}/{calendar.coverage.sourceRows} validated provider rows</span>
            <span className="badge" data-status={calendar.coverage.rejectedRows ? "delayed" : undefined}>{calendar.coverage.rejectedRows} rejected · {calendar.coverage.duplicateRows} duplicates</span>
          </div>}
        </div>
        {results.rows.length > 0 ? <>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Expected earnings dates table">
            <table className="data-table">
              <caption className="sr-only">Provider expected earnings dates. Not confirmed by issuers.</caption>
              <thead><tr>{["Company", "Expected report date", "Fiscal period end", "Timing & confirmation"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
              <tbody>{results.rows.map(row => <tr key={row.symbol + ":" + row.reportDate + ":" + row.fiscalDateEnding}>
                <th scope="row"><Link href={`/stocks/${row.symbol}`} prefetch={false} className="font-semibold underline"><CompanyLogo symbol={row.symbol} size={23}/> {row.symbol}</Link><p className="muted text-xs font-normal whitespace-normal">{row.name}</p></th>
                <td><time dateTime={row.reportDate}>{dateLabel(row.reportDate)}</time></td>
                <td>{row.fiscalDateEnding ? <time dateTime={row.fiscalDateEnding}>{dateLabel(row.fiscalDateEnding)}</time> : <span className="muted">Unavailable</span>}</td>
                <td><span className="badge" data-status="delayed">Expected date</span><p className="muted text-xs">Not issuer-confirmed · Time unavailable</p></td>
              </tr>)}</tbody>
            </table>
          </div>
          {results.pageCount > 1 && <nav aria-label="Calendar result pages" className="flex flex-wrap items-center justify-end gap-2 p-4">
            {results.page > 1 && <Link className="control" href={pagingUrl(filter, results.page - 1)} prefetch={false}>Previous</Link>}
            <span className="muted text-sm">Page {results.page} of {results.pageCount}</span>
            {results.page < results.pageCount && <Link className="control" href={pagingUrl(filter, results.page + 1)} prefetch={false}>Next</Link>}
          </nav>}
        </> : <p className="muted p-4">{calendar.status === "unavailable" ? "Provider dates unavailable. No expected dates were inferred." : "No matching validated dates for these filters. Other events may still be scheduled."}</p>}
      </section>
      <p className="muted text-xs">Calendar evidence does not alter rankings automatically. Review material announcements and the underlying financial and market evidence before making any investment decision.</p>
    </div>
  );
}
