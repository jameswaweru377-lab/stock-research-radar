import { CalendarMonth } from "./calendar-month";
import { UpcomingIpos } from "./upcoming-ipos";
import { calendarWindow, type CalendarFilter, type EarningsCalendar } from "../lib/calendar/earnings";
import { calendarItems, newYorkDay } from "../lib/calendar/items";

export function EarningsCalendarPanel({ calendar, filter, now }: { calendar: EarningsCalendar; filter: CalendarFilter; now: Date }) {
  const today = newYorkDay(now), end = calendarWindow(now).end;
  const items = calendarItems(calendar, filter, now);
  return (
    <div className="d-stack">
      <CalendarMonth items={items} today={today} lastMonth={end.slice(0, 7)}/>
      {calendar.status === "unavailable" && <p className="d-note">Company results dates: {calendar.reason}</p>}
      <UpcomingIpos/>
      <p className="muted text-xs">Calendar evidence does not alter rankings automatically. Review material announcements and the underlying financial and market evidence before making any investment decision.</p>
    </div>
  );
}
