import { describe, expect, it } from "vitest";
import { getPreset, parseMarketQuery } from "./market-screener";
import { calendarDay, researchIdea, researchIdeaHref, researchIdeas, secPeriod } from "./research-ideas";

describe("existing screener research ideas", () => {
  it("routes only to existing screens and their evidence views", () => {
    expect(researchIdeas.map(idea => idea.key)).toEqual(["quarter-growth", "profitable-growth", "value"]);
    for (const idea of researchIdeas) {
      const url = new URL(researchIdeaHref(idea.key), "https://radar.example");
      expect(url.pathname).toBe("/market-analysis");
      const query = parseMarketQuery(Object.fromEntries(url.searchParams));
      expect(query.preset).toBe(idea.key);
      expect(query.view).toBe(getPreset(idea.key).preferred);
      expect(query.filters).toEqual([]);
    }
    expect(researchIdea("all")).toBeUndefined();
    expect(researchIdea("quarter-growth")?.rule).toMatch(/15%.*positive prior-year profit/i);
  });

  it("keeps market sessions separate from the SEC data check date", () => {
    expect(calendarDay("2026-12-18")).toBe("2026-12-18");
    expect(calendarDay("2026-12-20T11:15:00Z")).toBeNull();
    expect(calendarDay("2026-12-20T11:15:00Z", true)).toBe("2026-12-20");
    expect(calendarDay("2026-02-30")).toBeNull();
    expect(calendarDay("2026-12-20Tabc", true)).toBeNull();
    expect(calendarDay(undefined)).toBeNull();
  });

  it("labels SEC frame periods without implying a filing date", () => {
    expect(secPeriod("CY2026Q3")).toBe("SEC frame: Q3 2026");
    expect(secPeriod("CY2025")).toBe("SEC frame: 2025");
    expect(secPeriod(null)).toBeNull();
    expect(secPeriod("CY2025Q5")).toBeNull();
  });
});
