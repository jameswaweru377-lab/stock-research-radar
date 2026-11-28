import { describe, expect, it, vi } from "vitest";
import { normalizeEarningsCalendar } from "../../../lib/calendar/earnings";
import { GET } from "./route";
const provider = vi.hoisted(() => ({ getEarningsCalendar: vi.fn() }));
vi.mock("../../../lib/calendar/provider", () => provider);

describe("calendar API", () => {
  it("returns a bounded filtered view without keys or private data", async () => {
    const date = new Date(), today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
    const csv = "symbol,name,reportDate,fiscalDateEnding,estimate,currency\nANF,Example Issuer," + today + ",,None,USD\nJPM,Other Issuer," + today + ",,None,USD\n";
    provider.getEarningsCalendar.mockResolvedValue(normalizeEarningsCalendar(csv, date.toISOString()));
    const response = await GET(new Request("https://example.test/api/calendar?q=ANF&horizon=7"));
    expect(response.headers.get("cache-control")).toContain("no-store");
    const payload = await response.json();
    expect(payload.calendar.rows.map((row: { symbol: string }) => row.symbol)).toEqual(["ANF"]);
    expect(payload.calendar.source).toContain("Alpha Vantage");
    expect(payload.calendar.coverage.validatedRows).toBe(2);
    expect(payload).toHaveProperty("official");
  });
});
