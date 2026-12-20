/** The dated items the Calendar page shows, built once so the Today page's Coming up card follows the same list. */
import { businessKind, type BusinessKind } from "../business-color";
import { easternInstant, macroEvents } from "../copilot/events";
import { shortCompanyName } from "../market/company-name";
import { marketEarlyCloses, marketHolidays } from "../studio/market-session";
import { calendarWindow, selectCalendar, selectOfficialCalendar, type CalendarFilter, type EarningsCalendar } from "./earnings";

/** `day` is a New York calendar date; `detail` already carries any Nairobi time. `at` is the exact instant when one is known. */
export type CalendarItem = { day: string; title: string; detail: string; kind: BusinessKind; type: "economy" | "closed" | "company" | "ipo"; symbol?: string; href?: string; at?: string };

const nyDay = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const nairobiDay = new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit" });
// Locale formatting is not a stable ISO date contract across Node and Worker ICU versions.
const isoDay=(formatter:Intl.DateTimeFormat,date:Date)=>{const p=Object.fromEntries(formatter.formatToParts(date).map(part=>[part.type,part.value]));return p.year+"-"+p.month+"-"+p.day;};
const nairobiClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const clock = (at: string) => nairobiClock.format(new Date(at)) + (isoDay(nairobiDay,new Date(at)) > isoDay(nyDay,new Date(at)) ? " next day" : "");
export const newYorkDay = (date: Date) => isoDay(nyDay,date);

const closedDays = new Set(marketHolidays.map(holiday => holiday.date));
/** A provider estimate on a weekend or a market holiday cannot be the real report day. */
const shakyDay = (day: string) => closedDays.has(day) || [0, 6].includes(new Date(day + "T12:00:00Z").getUTCDay());

const allFilter: CalendarFilter = { query: "", horizon: "all", page: 1 };

/** Market holidays, US economy releases, announced company events and expected results dates, soonest first. */
export function calendarItems(calendar: EarningsCalendar, filter: CalendarFilter, now: Date): CalendarItem[] {
  const official = selectOfficialCalendar(filter, now), symbols = [...new Set(calendar.rows.map(row => row.symbol))];
  const results = selectCalendar(calendar.rows, filter, now, symbols), end = calendarWindow(now).end, expected = [...results.rows];
  for (let page = results.page === 1 ? 2 : 1; page <= results.pageCount; page++) if (page !== results.page) expected.push(...selectCalendar(calendar.rows, { ...filter, page }, now, symbols).rows);
  const query = filter.query.toLowerCase();
  return [
    ...(query ? [] : marketHolidays.map(({ date, name }): CalendarItem => ({ day: date, title: "Market closed", detail: name, kind: "rest", type: "closed" }))),
    ...(query ? [] : marketEarlyCloses.map((day): CalendarItem => ({ day, at: easternInstant(day, "13:00"), title: "Early close", detail: "Market shuts at " + clock(easternInstant(day, "13:00")), kind: "rest", type: "closed" }))),
    ...(query ? [] : macroEvents.map((event): CalendarItem => ({ day: newYorkDay(new Date(event.at)), at: event.at, title: event.title.replace(" (tentative)", "").replace("US inflation (CPI)", "US inflation"), detail: clock(event.at) + (event.tentative ? ", not final" : ""), kind: /fed/i.test(event.title) ? "energy" : /jobs/i.test(event.title) ? "shop" : "media", type: "economy", href: event.url }))),
    ...official.map((event): CalendarItem => ({ day: newYorkDay(new Date(event.scheduledAt)), at: event.scheduledAt, title: event.symbol, detail: event.kind + ", " + clock(event.scheduledAt), kind: businessKind(event.symbol), type: "company", symbol: event.symbol, href: "/stocks/" + event.symbol })),
    ...expected.filter(row => !official.some(event => event.symbol === row.symbol && newYorkDay(new Date(event.scheduledAt)) === row.reportDate)).map((row): CalendarItem => ({ day: row.reportDate, title: shortCompanyName(row.name), detail: (row.quarter ? "Q" + row.quarter + " results" : "Results expected") + (shakyDay(row.reportDate) ? ", date not confirmed" : ""), kind: businessKind(row.symbol), type: "company", symbol: row.symbol, href: "/stocks/" + row.symbol })),
  ].filter(item => item.day <= end).sort((a, b) => a.day.localeCompare(b.day));
}

/** The calendar's next dated items from `today` (a New York date) on. A day with more than two company results becomes one line, so one busy day does not push the economy dates off the card. */
export function comingUp(items: CalendarItem[], today: string, limit = 5): CalendarItem[] {
  const next = items.filter(item => item.day >= today), out: CalendarItem[] = [];
  for (const day of [...new Set(next.map(item => item.day))]) {
    const onDay = next.filter(item => item.day === day), companies = onDay.filter(item => item.type === "company");
    const order = (item: CalendarItem) => (item.type === "closed" ? 0 : item.type === "economy" ? 1 : 2);
    const kept = companies.length > 2 ? [...onDay.filter(item => item.type !== "company"), {
      day, title: companies.length + " companies report results", detail: companies.slice(0, 2).map(item => item.title).join(", ") + " and " + (companies.length - 2) + " more",
      kind: companies[0].kind, type: "company" as const, href: "/calendar",
    }] : onDay;
    out.push(...kept.sort((a, b) => order(a) - order(b) || (a.at ?? "").localeCompare(b.at ?? "")));
    if (out.length >= limit) break;
  }
  return out.slice(0, limit);
}

/** What the Today page receives: the calendar's next items for the next 45 days, read with the Calendar page's own data. */
export function comingUpFromCalendar(calendar: EarningsCalendar, now: Date, limit = 8): CalendarItem[] {
  const today = newYorkDay(now), last = newYorkDay(new Date(now.valueOf() + 45 * 86_400_000));
  return comingUp(calendarItems(calendar, allFilter, now).filter(item => item.day <= last), today, limit);
}
