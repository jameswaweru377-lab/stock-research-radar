import { parseCalendarFilter, selectCalendar, selectOfficialCalendar } from "../../../lib/calendar/earnings";
import { getEarningsCalendar } from "../../../lib/calendar/provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const filter = parseCalendarFilter({ q: params.get("q"), horizon: params.get("horizon"), page: params.get("page") });
  const calendar = await getEarningsCalendar();
  const now = new Date();
  const { rows, ...pagination } = selectCalendar(calendar.rows, filter, now);
  return Response.json({
    calendar: { ...calendar, rows }, official: selectOfficialCalendar(filter, now),
    filter, pagination, checkedAt: now.toISOString(),
  }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
