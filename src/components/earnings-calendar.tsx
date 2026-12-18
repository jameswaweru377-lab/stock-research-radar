import { CalendarMonth, type CalendarItem } from "./calendar-month";
import { businessKind } from "../lib/business-color";
import { macroEvents } from "../lib/copilot/events";
import { shortCompanyName } from "../lib/market/company-name";
import { marketHolidays } from "../lib/studio/market-session";
import { UpcomingIpos } from "./upcoming-ipos";
import { calendarWindow, selectCalendar, selectOfficialCalendar, type CalendarFilter, type EarningsCalendar } from "../lib/calendar/earnings";

export function EarningsCalendarPanel({ calendar, filter, now }: { calendar: EarningsCalendar; filter: CalendarFilter; now: Date }) {
  const official = selectOfficialCalendar(filter, now);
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
    ...expected.filter(row => !official.some(event => event.symbol === row.symbol && nyDay.format(new Date(event.scheduledAt)) === row.reportDate)).map((row): CalendarItem => ({ day: row.reportDate, title: shortCompanyName(row.name), detail: (row.quarter ? "Q" + row.quarter + " results" : "Results expected") + (row.timing ? ", " + row.timing : ""), kind: businessKind(row.symbol), type: "company", symbol: row.symbol, href: "/stocks/" + row.symbol })),
  ].filter(item => item.day <= end).sort((a, b) => a.day.localeCompare(b.day));
  return (
    <div className="d-stack">
      <CalendarMonth items={items} today={today} lastMonth={end.slice(0, 7)}/>
      {calendar.status === "unavailable" && <p className="d-note">Company results dates: {calendar.reason}</p>}
      <UpcomingIpos/>
      <p className="muted text-xs">Calendar evidence does not alter rankings automatically. Review material announcements and the underlying financial and market evidence before making any investment decision.</p>
    </div>
  );
}
