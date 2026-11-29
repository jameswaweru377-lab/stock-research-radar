import Link from "next/link";
import { CompanyLogo } from "./company-logo";
import { officialCalendar, selectCalendar, selectOfficialCalendar, type CalendarFilter, type EarningsCalendar } from "../lib/calendar/earnings";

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
  const firstDay = nyDay.format(now);
  const days = Array.from({length:7}, (_,index)=>new Date(Date.parse(firstDay+"T00:00:00Z")+index*86_400_000).toISOString().slice(0,10));
  const preview = days.map(day=>({ day, official:official.filter(event=>nyDay.format(new Date(event.scheduledAt))===day), expected:results.rows.filter(row=>row.reportDate===day) }));
  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <p className="eyebrow">Research desk</p>
        <h1 className="text-3xl font-semibold tracking-tight">Earnings &amp; events calendar</h1>
        <p className="muted max-w-3xl">Plan when to review company results and investor events. An expected date is a planning aid, not a trading signal or a confirmed announcement.</p>
      </header>
      <section aria-label="Calendar filters" className="panel space-y-3 p-4">
        <form action="/calendar" method="get" className="flex flex-wrap items-end gap-3">
          <label htmlFor="calendar-q" className="flex min-w-0 basis-full flex-1 flex-col gap-1 sm:basis-auto">
            <span className="font-medium text-sm">Search company or ticker</span>
            <input id="calendar-q" name="q" type="search" maxLength={80} placeholder="e.g. ANF or JPM" defaultValue={filter.query} className="control w-full" />
          </label>
          <label htmlFor="calendar-horizon" className="flex min-w-0 basis-full flex-1 flex-col gap-1 sm:basis-auto sm:flex-none">
            <span className="font-medium text-sm">Upcoming window</span>
            <select id="calendar-horizon" name="horizon" defaultValue={filter.horizon} className="control">
              <option value="7">Next 7 calendar days</option>
              <option value="30">Next 30 calendar days</option>
              <option value="all">Next 3 months</option>
            </select>
          </label>
          <button className="action" type="submit">Apply filters</button>
          <Link className="control" href="/calendar" prefetch={false}>Clear</Link>
        </form>
        <p className="muted text-xs">Calendar windows use New York dates. No provider calls are made per ticker or per filter.</p>
      </section>
      <section className="panel studio-card" aria-label="Next seven days calendar preview">
        <div className="studio-card-title"><h2>Upcoming week</h2><span className="studio-chip">New York calendar dates</span></div>
        <p className="studio-meta">Preview of current filtered results. Expected events do not have a verified release time; detailed lists and sources follow below. An empty day is not proof that no events are scheduled.</p>
        <div className="studio-scroll" tabIndex={0} role="region" aria-label="Seven day earnings preview">
          <div className="studio-calendar-grid">{preview.map(({day,official,expected})=><div className="studio-calendar-day" key={day}>
            <strong>{new Date(day+"T00:00:00Z").toLocaleDateString("en-GB",{weekday:"short",month:"short",day:"numeric",timeZone:"UTC"})}</strong>
            {official.map(event=><a href={event.url} target="_blank" rel="noopener noreferrer" className="studio-calendar-event" data-tone="positive" key={event.symbol+event.scheduledAt}><b><CompanyLogo symbol={event.symbol} size={20}/> {event.symbol}</b><span>{event.kind}</span><small>{officialTime(event.scheduledAt)}</small></a>)}
            {expected.map(row=><Link href={`/stocks/${row.symbol}`} className="studio-calendar-event" key={row.symbol+row.reportDate+row.fiscalDateEnding}><b><CompanyLogo symbol={row.symbol} size={20}/> {row.symbol}</b><small>Expected earnings · time unknown</small></Link>)}
            {!official.length&&!expected.length&&<p className="studio-meta">No shown events</p>}
          </div>)}</div>
        </div>
      </section>
      <section className="panel overflow-hidden" aria-labelledby="calendar-official">
        <div className="space-y-2 border-b border-[var(--line)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="calendar-official" className="text-xl font-semibold">Official issuer announcements</h2>
            <span className="badge" data-status={officialCount ? "ok" : "error"}>{officialCount ? `${officialCount} current verified event${officialCount === 1 ? "" : "s"}` : "Verification unavailable"}</span>
          </div>
          <p className="muted text-sm">Manually verified primary investor-relations links. Events expire from this list after seven days without a new verification or when the announced time has passed. Schedules can change. This is not live or comprehensive coverage.</p>
        </div>
        {official.length ? <ul className="divide-y divide-[var(--line)]">
          {official.map(event => (
            <li key={event.symbol + event.scheduledAt} className="space-y-2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/stocks/${event.symbol}`} prefetch={false} className="font-semibold text-[var(--accent)] underline"><CompanyLogo symbol={event.symbol} size={23}/> {event.symbol}</Link>
                <span className="badge" data-status="ok">Issuer announced</span>
                <span className="badge">{event.kind}</span>
              </div>
              <h3 className="font-semibold">{event.title}</h3>
              <p className="text-sm"><time dateTime={event.scheduledAt} title={event.scheduledAt}>{officialTime(event.scheduledAt)}</time> · {event.scheduledAt.replace("T", " ").slice(0, 16)} UTC</p>
              <p className="muted text-xs">Manually verified on <time dateTime={event.verifiedOn}>{event.verifiedOn}</time>.</p>
              <a href={event.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-[var(--accent)] underline">Read official announcement <span className="sr-only">(opens in new tab)</span></a>
            </li>
          ))}
        </ul> : <p className="muted p-4">{officialCount ? "No currently verified announcements match these filters." : "No currently verified upcoming issuer announcements. This does not mean none are scheduled."}</p>}
      </section>
      <section className="panel overflow-hidden" aria-labelledby="calendar-expected">
        <div className="space-y-2 border-b border-[var(--line)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="calendar-expected" className="text-xl font-semibold">Provider expected earnings</h2>
            <span className="badge" data-status={calendar.status === "ok" ? "ok" : calendar.status === "partial" ? "delayed" : "error"}>
              {calendar.status === "ok" ? "Feed checked" : calendar.status === "partial" ? "Partial coverage" : "Unavailable"}
            </span>
          </div>
          <p className="text-sm">{calendar.reason}</p>
          <p className="muted text-xs">Source: <a className="text-[var(--accent)] underline" href={calendar.sourceUrl} target="_blank" rel="noopener noreferrer">{calendar.source}</a>.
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
                <th scope="row"><Link href={`/stocks/${row.symbol}`} prefetch={false} className="font-semibold text-[var(--accent)] underline"><CompanyLogo symbol={row.symbol} size={23}/> {row.symbol}</Link><p className="muted text-xs font-normal whitespace-normal">{row.name}</p></th>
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
