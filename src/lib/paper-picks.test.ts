import { describe, expect, it } from "vitest";
import { closeEndedDayPicks, closePick, markPicks, openPick, parsePicks, pickResultPct, pickWorstDropPct, summarize } from "./paper-picks";

const t = (s: string) => new Date(s);
describe("paper picks", () => {
  const start = t("2026-12-15T15:00:00Z"); // 10:00 New York
  it("tracks profit, worst drop and the alert from observed prices only", () => {
    let p = openPick([], { symbol: "ABC", mode: "long", price: 10, now: start, alertPct: 10 });
    p = markPicks(p, "ABC", 8.5, t("2026-12-15T15:10:00Z"));
    p = markPicks(p, "ABC", 11, t("2026-12-15T15:20:00Z"));
    expect(p[0].alerted).toBe(true);
    expect(pickWorstDropPct(p[0])).toBeCloseTo(-15);
    expect(pickResultPct(p[0])).toBeCloseTo(10);
  });
  it("ignores other symbols and bad prices", () => {
    const p = openPick([], { symbol: "ABC", mode: "day", price: 10, now: start });
    expect(markPicks(p, "XYZ", 1, start)[0].lastPrice).toBe(10);
    expect(markPicks(p, "ABC", -3, start)[0].lastPrice).toBe(10);
    expect(openPick([], { symbol: "ABC", mode: "day", price: 0, now: start })).toEqual([]);
  });
  it("closes today-only picks after 4pm New York or the next day, at the last seen price", () => {
    let p = openPick([], { symbol: "ABC", mode: "day", price: 10, now: start });
    p = markPicks(p, "ABC", 9, t("2026-12-15T20:00:00Z"));
    expect(closeEndedDayPicks(p, t("2026-12-15T20:30:00Z"))[0].status).toBe("open"); // 15:30 NY
    const closed = closeEndedDayPicks(p, t("2026-12-15T21:05:00Z"))[0]; // 16:05 NY
    expect(closed).toMatchObject({ status: "closed", exitPrice: 9, closeReason: "day-end" });
    expect(closeEndedDayPicks(p, t("2026-12-16T15:00:00Z"))[0].status).toBe("closed");
  });
  it("never auto-closes long-term picks", () => {
    const p = openPick([], { symbol: "ABC", mode: "long", price: 10, now: start });
    expect(closeEndedDayPicks(p, t("2027-03-01T15:00:00Z"))[0].status).toBe("open");
  });
  it("summarizes closed picks and survives bad storage", () => {
    let p = openPick([], { symbol: "A", mode: "long", price: 10, now: start });
    p = openPick(p, { symbol: "B", mode: "long", price: 10, now: t("2026-12-15T15:01:00Z") });
    p = closePick(p, p[0].id, 12, start); p = closePick(p, p[1].id, 9, start);
    const s = summarize(p);
    expect(s).toMatchObject({ closed: 2, wins: 1 });
    expect(s.avgPct).toBeCloseTo(5);
    expect(parsePicks("not json")).toEqual([]);
    expect(parsePicks(JSON.stringify(p))).toHaveLength(2);
    expect(parsePicks(JSON.stringify([{ id: 1 }]))).toEqual([]);
  });
});
