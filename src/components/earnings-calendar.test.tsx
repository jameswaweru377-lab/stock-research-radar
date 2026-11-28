import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { EarningsCalendarPanel } from "./earnings-calendar";
import { unavailableCalendar, normalizeEarningsCalendar, type CalendarFilter } from "../lib/calendar/earnings";
const now = new Date("2026-11-29T15:00:00Z");
const filter: CalendarFilter = { query: "", horizon: "all", page: 1 };
const csv = "symbol,name,reportDate,fiscalDateEnding,estimate,currency\nANF,Example Issuer,2026-12-02,,None,USD\n";

describe("earnings calendar presentation", () => {
  it("distinguishes issuer announcements and missing provider coverage, with source provenance", () => {
    const markup = renderToStaticMarkup(<EarningsCalendarPanel calendar={unavailableCalendar("Not enabled")} filter={filter} now={now} />);
    expect(markup).toContain("Official issuer announcements");
    expect(markup).toContain("Fourth-quarter 2026 earnings conference call");
    expect(markup).toContain("Manually verified");
    expect(markup).toContain("investor.nvidia.com");
    expect(markup).toContain("Provider expected earnings");
    expect(markup).toContain("Not enabled");
    expect(markup).toContain("Unavailable");
    expect(markup).not.toContain("No upcoming earnings");
  });

  it("renders date-only provider estimates, coverage and accessible filter controls", () => {
    const markup = renderToStaticMarkup(<EarningsCalendarPanel calendar={normalizeEarningsCalendar(csv, now.toISOString())} filter={filter} now={now} />);
    expect(markup).toContain("Expected date");
    expect(markup).toContain("Not issuer-confirmed");
    expect(markup).toContain("2026-12-02");
    expect(markup).toContain("Time unavailable");
    expect(markup).toContain("Alpha Vantage Earnings Calendar");
    expect(markup).toContain("2026-11-29");
    expect(markup).toContain("Search company or ticker");
    expect(markup).toContain('name="horizon"');
    expect(markup).toContain('href="/stocks/ANF"');
    expect(markup).toContain("not full-market coverage");
  });

  it("filters without substituting fake dates, and explains expired official checks", () => {
    const markup = renderToStaticMarkup(<EarningsCalendarPanel calendar={normalizeEarningsCalendar(csv, now.toISOString())}
      filter={{ ...filter, query: "JPM" }} now={now} />);
    expect(markup).toContain("Fourth-quarter 2026 earnings conference call");
    expect(markup).not.toContain("NVIDIA");
    expect(markup).not.toContain("Example Issuer");
    expect(markup).toContain("No matching validated dates");
    const expired = renderToStaticMarkup(<EarningsCalendarPanel calendar={unavailableCalendar("Not enabled")} filter={filter} now={new Date("2026-12-07T00:00:00Z")} />);
    expect(expired).toContain("No currently verified upcoming issuer announcements");
    expect(expired).not.toContain("Fourth-quarter 2026 earnings conference call");
  });
});
