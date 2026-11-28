import type { Metadata } from "next";
import { EarningsCalendarPanel } from "../../components/earnings-calendar";
import { parseCalendarFilter } from "../../lib/calendar/earnings";
import { getEarningsCalendar } from "../../lib/calendar/provider";

export const metadata: Metadata = { title: "Earnings & events calendar" };
export const dynamic = "force-dynamic";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filter = parseCalendarFilter(await searchParams);
  const calendar = await getEarningsCalendar();
  return <EarningsCalendarPanel calendar={calendar} filter={filter} now={new Date()} />;
}
