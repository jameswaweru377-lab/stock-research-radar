import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { EarningsCalendarPanel } from "./earnings-calendar";
import { unavailableCalendar, normalizeEarningsCalendar, type CalendarFilter } from "../lib/calendar/earnings";
const now = new Date("2026-11-29T15:00:00Z");
const filter: CalendarFilter = { query: "", horizon: "all", page: 1 };
const csv = "symbol,name,reportDate,fiscalDateEnding,estimate,currency\nANF,Example Issuer,2026-12-02,,None,USD\n";

describe("earnings calendar presentation", () => {
  it("shows provider dates and market events in the month grid, with IPOs below", () => {
    const markup = renderToStaticMarkup(<EarningsCalendarPanel calendar={normalizeEarningsCalendar(csv, now.toISOString())} filter={filter} now={now} />);
    expect(markup).toContain('href="/stocks/ANF"');
    expect(markup).toContain("Upcoming IPOs");
    expect(markup).not.toContain("Provider expected earnings");
  });

  it("discloses partial company coverage without hiding known dates",()=>{
    const calendar={...normalizeEarningsCalendar(csv,now.toISOString()),status:"partial" as const,reason:"Some dates could not be loaded."};
    const markup=renderToStaticMarkup(<EarningsCalendarPanel calendar={calendar} filter={filter} now={now}/>);
    expect(markup).toContain("Some dates could not be loaded");expect(markup).toContain('href="/stocks/ANF"');
  });
  it("still renders when the provider is unavailable", () => {
    const markup = renderToStaticMarkup(<EarningsCalendarPanel calendar={unavailableCalendar("Not enabled")} filter={filter} now={now} />);
    expect(markup).toContain("Upcoming IPOs");
    expect(markup).not.toContain("No upcoming earnings");
  });
});
