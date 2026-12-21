import { getEarningsCalendar } from "../../../../lib/calendar/provider";
import { comingUpFromCalendar } from "../../../../lib/calendar/items";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

/** The Today page loads provider earnings here after its initial official-calendar render. */
export async function GET() {
  const calendar = await getEarningsCalendar();
  return Response.json({ items: comingUpFromCalendar(calendar, new Date()), complete: calendar.status !== "unavailable" }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
