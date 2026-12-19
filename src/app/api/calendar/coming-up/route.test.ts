import { describe, expect, it, vi } from "vitest";
import { unavailableCalendar } from "../../../../lib/calendar/earnings";
import { GET } from "./route";
const provider = vi.hoisted(() => ({ getEarningsCalendar: vi.fn() }));
vi.mock("../../../../lib/calendar/provider", () => provider);

describe("Coming up API", () => {
  it("returns the calendar's next items and says when company dates are missing", async () => {
    provider.getEarningsCalendar.mockResolvedValue(unavailableCalendar("off"));
    const response = await GET();
    expect(response.headers.get("cache-control")).toContain("no-store");
    const payload = await response.json();
    expect(payload.complete).toBe(false);
    expect(payload.items.length).toBeGreaterThan(0);
  });
});
