import { describe, expect, it } from "vitest";
import { unavailableCalendar, type EarningsCalendar, type EarningsRow } from "./earnings";
import { calendarItems, comingUp, comingUpFromCalendar, newYorkDay, type CalendarItem } from "./items";

const now = new Date("2026-12-19T11:00:00Z");
const row = (symbol: string, reportDate: string, quarter?: number): EarningsRow => ({ symbol, name: symbol + " Inc.", reportDate, fiscalDateEnding: null, status: "expected", quarter });
const calendar = (rows: EarningsRow[]): EarningsCalendar => ({ ...unavailableCalendar(""), status: "ok", reason: "", retrievedAt: now.toISOString(), rows });

describe("Coming up follows the Calendar", () => {
  it("lists company results, market holidays and economy dates soonest first, before the next economy date", () => {
    const items = comingUpFromCalendar(calendar([row("WS", "2026-12-23", 2), row("JPM", "2027-01-14", 4)]), now, 5);
    expect(items.map(item => item.day + " " + item.title)).toEqual([
      "2026-12-23 WS", "2026-12-24 Early close", "2026-12-25 Market closed", "2027-01-01 Market closed", "2027-01-08 US jobs report",
    ]);
    expect(items[0].detail).toBe("Q2 results");
  });

  it("still shows the economy dates and holidays when the company calendar is unavailable", () => {
    const items = comingUpFromCalendar(unavailableCalendar("off"), now, 4);
    expect(items.map(item => item.title)).toEqual(["Early close", "Market closed", "Market closed", "US jobs report"]);
    expect(items[0].detail).toBe("Market shuts at 21:00");
    expect(items[3].at).toBe("2027-01-08T13:30:00.000Z");
  });

  it("leaves out the provider's before/after label and flags an estimate on a closed day", () => {
    const items = calendarItems(calendar([{ ...row("JPM", "2027-01-14", 4), timing: "after the close" }, row("DHI", "2027-01-18", 1)]), { query: "", horizon: "all", page: 1 }, now);
    expect(items.find(item => item.symbol === "JPM")?.detail).toBe("Q4 results");
    expect(items.find(item => item.symbol === "DHI")?.detail).toBe("Q1 results, date not confirmed");
  });

  it("keeps a busy results day to one line", () => {
    const items: CalendarItem[] = ["AAA", "BBB", "CCC", "DDD"].map(symbol => ({ day: "2027-01-27", title: symbol, detail: "Q1 results", kind: "tech", type: "company" }));
    const [busy] = comingUp([...items, { day: "2027-01-27", title: "Fed", detail: "22:00", kind: "energy", type: "economy" }], "2027-01-20");
    expect(busy.title).toBe("Fed");
    expect(comingUp(items, "2027-01-20")).toEqual([expect.objectContaining({ title: "4 companies report results", detail: "AAA, BBB and 2 more", href: "/calendar" })]);
  });

  it("is the same list the Calendar page draws", () => {
    const cal = calendar([row("WS", "2026-12-23", 2)]), all = calendarItems(cal, { query: "", horizon: "all", page: 1 }, now);
    for (const item of comingUpFromCalendar(cal, now)) expect(all).toContainEqual(item);
  });
});

it("uses ISO New York dates across UTC midnight and daylight saving changes",()=>{
  expect(newYorkDay(new Date("2026-12-20T04:59:59Z"))).toBe("2026-12-19");
  expect(newYorkDay(new Date("2026-12-20T05:00:00Z"))).toBe("2026-12-20");
  expect(newYorkDay(new Date("2027-07-02T04:00:00Z"))).toBe("2027-07-02");
});
