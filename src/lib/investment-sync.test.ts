import { describe, expect, it } from "vitest";
import { syncFreshness } from "./investment-sync";

describe("holdings sheet sync freshness", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  it("treats an hourly sync as fresh", () => {
    expect(syncFreshness("2026-12-11T10:30:00Z", now)).toEqual({ stale: false, hours: 1, message: null });
  });
  it("warns in hours, then days, once the sync stops", () => {
    expect(syncFreshness("2026-12-11T07:00:00Z", now).message).toContain("5 hours ago");
    expect(syncFreshness("2026-12-01T17:19:00Z", now)).toMatchObject({ stale: true, hours: 234 });
    expect(syncFreshness("2026-12-01T17:19:00Z", now).message).toContain("9 days ago");
  });
  it("warns when the sync time is missing", () => {
    expect(syncFreshness(null, now)).toMatchObject({ stale: true, hours: null });
    expect(syncFreshness("not a date", now).stale).toBe(true);
  });
});
